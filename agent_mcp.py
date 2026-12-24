"""Stateless Streamable HTTP endpoint for importing alphaTex arrangements."""

import hashlib
import json
import secrets
import subprocess
import threading
from pathlib import Path

VALIDATOR = Path(__file__).resolve().parent / "frontend" / "validate.mjs"
PARSE_SLOTS = threading.BoundedSemaphore(2)
MODERN = "2026-07-28"
LEGACY = ("2025-11-25", "2025-06-18", "2025-03-26")
INFO = {"name": "kama-guitar", "version": "1.0.0"}
INSTRUCTIONS = "用 validate_arrangement 校验 alphaTex，修正错误后用 import_arrangement 导入当前授权账号。"
SCHEMA = {
    "type": "object",
    "properties": {
        "source": {
            "type": "string",
            "minLength": 1,
            "maxLength": 150000,
            "description": r'完整的单轨六弦吉他 alphaTex 纯文本，包含 \title、\tempo、\chord、\ts。歌词用 lyrics "字" 标注，不要代码围栏。',
        }
    },
    "required": ["source"],
    "additionalProperties": False,
}
TOOLS = [
    {
        "name": name,
        "description": description,
        "inputSchema": SCHEMA,
        "annotations": {
            "readOnlyHint": read_only,
            "destructiveHint": False,
            "idempotentHint": True,
            "openWorldHint": False,
        },
    }
    for name, description, read_only in [
        (
            "validate_arrangement",
            "校验编曲并返回曲名、拍号、速度、和弦和歌词信息，不写入曲库。",
            True,
        ),
        (
            "import_arrangement",
            "校验并新增到授权用户的曲库。相同内容只保存一次，不覆盖同名编曲。",
            False,
        ),
    ]
]


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def validate(source):
    if not source or len(source) > 150_000 or source.startswith("```"):
        raise ValueError("请传入 15 万字以内的 alphaTex 纯文本，不要 Markdown 围栏。")
    if not PARSE_SLOTS.acquire(timeout=2):
        raise ValueError("校验器正在忙，请稍后重试。")
    try:
        result = subprocess.run(
            [
                "node",
                "--experimental-strip-types",
                "--max-old-space-size=192",
                str(VALIDATOR),
            ],
            input=source.encode(),
            capture_output=True,
            timeout=12,
            check=True,
        )
        score = json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        raise ValueError("解析超时，请简化乐谱。") from None
    except (OSError, subprocess.CalledProcessError, json.JSONDecodeError):
        raise ValueError(
            "校验器不可用，请检查服务端 Node.js 版本和前端依赖。"
        ) from None
    finally:
        PARSE_SLOTS.release()
    if "error" in score:
        raise ValueError(score["error"])
    return score


def call_tool(store, user_id, digest, name, source):
    try:
        source = source.strip()
        summary = validate(source)
        if name == "import_arrangement":
            song, created = store.save_song(
                user_id, secrets.token_hex(16), summary["title"], source, grant=digest
            )
            if not song:
                raise ValueError("曲库已满，请用户先在页面清理曲目。")
            summary.update(
                status="imported" if created else "already_exists", songId=song["id"]
            )
        else:
            summary.update(status="valid")
        return {
            "content": [
                {"type": "text", "text": json.dumps(summary, ensure_ascii=False)}
            ],
            "structuredContent": summary,
            "isError": False,
        }
    except ValueError as exc:
        return {"content": [{"type": "text", "text": str(exc)}], "isError": True}


def handle_mcp(http, store):
    # This endpoint never accepts a browser login cookie as an agent credential.
    auth = http.headers.get("Authorization", "").split()
    if len(auth) == 2 and auth[0].lower() == "bearer" and auth[1].startswith("kama_"):
        digest = token_digest(auth[1])
        user_id = store.agent_user(digest)
    else:
        user_id = None
    if not user_id:
        http.send_json(
            401,
            {"error": "验证码无效，请在 AI Agent 页面重新复制指令。"},
            headers={"WWW-Authenticate": 'Bearer realm="Kama Guitar"'},
        )
        return
    if http.command != "POST":
        http.send_json(405, {"error": "Use POST"}, headers={"Allow": "POST"})
        return

    envelope = {"jsonrpc": "2.0", "id": None}

    def fail(code, message, status=400, **extra):
        error = {"code": code, "message": message, **extra}
        http.send_json(status, {**envelope, "error": error})

    if http.headers.get_content_type() != "application/json":
        return fail(-32600, "Expected application/json", 415)
    try:
        body = http.read_json(limit=1_900_000)
    except json.JSONDecodeError:
        return fail(-32700, "Parse error")
    except ValueError:
        return fail(-32600, "Invalid request")
    method = body.get("method")
    if body.get("jsonrpc") != "2.0" or not isinstance(method, str):
        return fail(-32600, "Invalid request")
    if "id" in body:
        if type(body["id"]) not in (str, int):
            return fail(-32600, "Invalid id")
        envelope["id"] = body["id"]
    params = body.get("params", {})
    if not isinstance(params, dict) or not isinstance(params.get("_meta", {}), dict):
        return fail(-32602, "Invalid params")
    version = http.headers.get("MCP-Protocol-Version")
    meta_version = params.get("_meta", {}).get(
        "io.modelcontextprotocol/protocolVersion"
    )
    if version and version not in (MODERN, *LEGACY):
        return fail(
            -32022,
            "Unsupported protocol version",
            data={"requested": version, "supported": [MODERN, *LEGACY]},
        )
    if (version == MODERN or meta_version) and (
        version != meta_version
        or http.headers.get("Mcp-Method") != method
        or method == "tools/call"
        and http.headers.get("Mcp-Name") != params.get("name")
    ):
        return fail(-32020, "Header mismatch")
    if "id" not in body:
        if not method.startswith("notifications/"):
            return fail(-32600, "Request id required")
        http.send_response(202)
        http.send_header("Content-Length", "0")
        http.end_headers()
        return
    if method == "initialize":
        requested = params.get("protocolVersion")
        result = {
            "protocolVersion": requested if requested in LEGACY else LEGACY[0],
            "capabilities": {"tools": {}},
            "serverInfo": INFO,
            "instructions": INSTRUCTIONS,
        }
    elif method == "server/discover":
        result = {
            "supportedVersions": [MODERN, *LEGACY],
            "capabilities": {"tools": {}},
            "_meta": {"io.modelcontextprotocol/serverInfo": INFO},
            "instructions": INSTRUCTIONS,
            "cacheScope": "private",
            "ttlMs": 0,
        }
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": TOOLS}
        if version == MODERN:
            result.update(cacheScope="private", ttlMs=0)
    elif method == "tools/call":
        name, args = params.get("name"), params.get("arguments")
        if not any(tool["name"] == name for tool in TOOLS):
            return fail(-32602, "Unknown tool", 200)
        if (
            not isinstance(args, dict)
            or set(args) != {"source"}
            or not isinstance(args["source"], str)
        ):
            return fail(-32602, "只接受字符串参数 source。", 200)
        result = call_tool(store, user_id, digest, name, args["source"])
    else:
        return fail(-32601, "Method not found", 404 if version == MODERN else 200)
    if version == MODERN or method == "server/discover":
        result["resultType"] = "complete"
    http.send_json(200, {**envelope, "result": result})
