# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=1.20,<2"]
# ///
"""Run with uv run check_mcp.py. Uses a temporary in-memory account only."""

import asyncio
import os
import threading
from pathlib import Path

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

os.environ["GUITAR_DB"] = ":memory:"
import app


async def check(base):
    async with httpx.AsyncClient(base_url=base, trust_env=False) as browser:

        async def register(username):
            response = await browser.post(
                "/api/register",
                json={"username": username, "password": app.secrets.token_urlsafe()},
            )
            return {"X-Kama-Account": str(response.json()["user"]["id"])}

        assert (await browser.post("/api/agent")).status_code == 401
        account = await register("sample")
        assert (await browser.post("/api/mcp")).status_code == 401
        access = (await browser.post("/api/agent", headers=account)).json()
        assert "token" not in (await browser.get("/api/agent", headers=account)).json()
        auth = {"Authorization": "Bearer " + access["token"]}
        assert (
            await browser.get(
                "/api/mcp", headers={**auth, "Origin": "https://example.org"}
            )
        ).status_code == 403
        version = "2026-07-28"
        meta = {
            "io.modelcontextprotocol/protocolVersion": version,
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": {"name": "check", "version": "1"},
        }
        for method in ["server/discover", "tools/list", "tools/call"]:
            headers = {**auth, "MCP-Protocol-Version": version, "Mcp-Method": method}
            params = {"_meta": meta}
            if method == "tools/call":
                headers["Mcp-Name"] = "validate_arrangement"
                params.update(
                    name="validate_arrangement",
                    arguments={"source": Path("docs/c-am.atex").read_text()},
                )
            payload = {"jsonrpc": "2.0", "method": method, "params": params, "id": 1}
            reply = await browser.post("/api/mcp", headers=headers, json=payload)
            assert reply.json()["result"]["resultType"] == "complete"
            if method == "tools/call":
                assert reply.json()["result"]["structuredContent"]["status"] == "valid"
                headers["Mcp-Name"] = "import_arrangement"
                assert (
                    await browser.post("/api/mcp", headers=headers, json=payload)
                ).status_code == 400
        async with (
            httpx.AsyncClient(headers=auth, trust_env=False) as client,
            streamable_http_client(base + "/api/mcp", http_client=client) as (
                reader,
                writer,
                _,
            ),
            ClientSession(reader, writer) as session,
        ):
            print("MCP", (await session.initialize()).protocolVersion)
            tools = await session.list_tools()
            assert [t.name for t in tools.tools] == [
                "validate_arrangement",
                "import_arrangement",
            ]
            source = (
                Path("docs/c-am.atex")
                .read_text()
                .replace('ch "C"', 'ch "C" lyrics "风"')
            )
            bad = await session.call_tool(
                "import_arrangement", {"source": source.replace("3.5", "1.5")}
            )
            assert bad.isError and "第 1 小节" in bad.content[0].text
            for name, status in [
                ("validate_arrangement", "valid"),
                ("import_arrangement", "imported"),
                ("import_arrangement", "already_exists"),
            ]:
                result = await session.call_tool(name, {"source": source})
                assert not result.isError and result.structuredContent["hasLyrics"]
                assert result.structuredContent["status"] == status
                data = (await browser.get("/api/songs")).json()
                assert data["selected"] == "demo"
                assert len(data["songs"]) == (0 if status == "valid" else 1)
        other = await register("other")
        assert (await browser.get("/api/songs")).json()["songs"] == []
        assert (await browser.delete("/api/agent", headers=account)).status_code == 403
        assert not (await browser.get("/api/agent", headers=other)).json()["expires"]
        user_id = int(account["X-Kama-Account"])
        rotated = app.STORE.agent_access(user_id, "POST")
        assert (await browser.post("/api/mcp", headers=auth)).status_code == 401
        auth = {"Authorization": "Bearer " + rotated["token"]}
        app.STORE.conn.execute(
            "UPDATE agent_grants SET expires = 0 WHERE user_id = ?", (user_id,)
        )
        assert (await browser.post("/api/mcp", headers=auth)).status_code == 401
        app.STORE.agent_access(user_id, "DELETE")
        print("Validation, import, deduplication, isolation and revocation passed")


if __name__ == "__main__":
    with app.ThreadingHTTPServer(("127.0.0.1", 0), app.AppHandler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            asyncio.run(check(f"http://127.0.0.1:{server.server_port}"))
        finally:
            server.shutdown()
