import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { agentAccess, type AgentAccess, type User } from "../auth";
import { Dialog } from "../components/ui/dialog";
import { rules } from "./arrangement";

const endpoint = new URL("/api/mcp", window.location.origin).href;
const local = ["localhost", "127.0.0.1", "[::1]"].includes(
  window.location.hostname,
);
const agentPrompt = (
  token: string,
) => String.raw`请用 Kama Guitar MCP 帮我编曲并导入我的曲库。如果我还没提供歌名、难度或想练的节奏，先向我询问。

连接地址 ${endpoint}
验证码 ${token}
使用 Streamable HTTP MCP，请求头 Authorization: Bearer <验证码>（替换为上面的验证码）。仅向上述地址发送验证码，不要回显或写入文件。若无法连接，请直接给我可手动导入的 .atex 文件。

编曲要求
生成 .atex 文件，使用 alphaTab 1.9 可解析的 alphaTex 纯文本，曲名最多 200 字，全谱最多 15 万字。不要 Markdown 围栏。
${rules}
带歌词的小节示例（4/4 拍，已定义 C 和弦）
:8 3.5{ch "C" lyrics "风"} 0.3{lyrics "吹"} 1.2{lyrics "过"} 0.1 1.2{lyrics "街"} 0.3{lyrics "角"} 1.2 0.1

上传流程
1. 调用 validate_arrangement，唯一参数 source 是整份 alphaTex 字符串。根据报错修改并重新校验，不能跳过失败的校验。
2. 校验通过后，调用 import_arrangement，传入相同的 source。两个工具都只接受 {"source":"完整的 alphaTex 纯文本"}，不要传用户 ID、文件路径或音频。
3. 返回 imported 表示新增成功，already_exists 表示已经在曲库中。相同内容不用重传，同名不同谱会另存。请告诉我实际结果、曲名、小节数、BPM 和是否含歌词。失败时说明原因，不要声称已上传。`;

function CopyButton({
  label,
  value,
  primary = false,
}: {
  label: string;
  value: string;
  primary?: boolean;
}) {
  const [state, setState] = useState<"ready" | "copied" | "manual">("ready");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("ready"), 2200);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <>
      <button
        className={"pill" + (primary ? " primary" : "")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setState("copied");
          } catch {
            setState("manual");
          }
        }}
      >
        {state === "copied" ? <Check /> : <Copy />}
        {state === "copied" ? "已复制" : label}
      </button>
      {state === "manual" && (
        <textarea
          aria-label={"手动" + label}
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}

export function Agent({ user, close }: { user: User; close: () => void }) {
  const [access, setAccess] = useState<AgentAccess>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let ignore = false;
    agentAccess(user.id, "PUT")
      .then((data) => {
        if (!ignore) setAccess(data);
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [user.id]);

  async function change(method: "PUT" | "POST") {
    setAccess(undefined);
    setBusy(true);
    setError("");
    try {
      setAccess(await agentAccess(user.id, method));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={close}
      title="AI Agent"
      description="让 AI 帮你编曲，直接存入我的曲库。"
    >
      <div className="agent room-scope">
        <section>
          <h3>
            <span>1</span>打开常用的 AI 工具
          </h3>
          <p>比如 WorkBuddy、ChatGPT。</p>
        </section>
        <section>
          <h3>
            <span>2</span>复制指令，发给 AI
          </h3>
          <p>把指令和歌名一起发过去，里面已包含谱面格式、上传方法和验证码。</p>
          {access ? (
            <>
              <CopyButton
                key={access.token}
                primary
                label="一键复制"
                value={agentPrompt(access.token)}
              />
              <div className="agent-row">
                <code>验证码 ····{access.token.slice(-6)}</code>
                <button
                  className="agent-revoke"
                  onClick={() => {
                    if (
                      window.confirm(
                        "重置后旧验证码立即失效，需要重新复制指令。确定重置吗？",
                      )
                    )
                      void change("POST");
                  }}
                >
                  重置验证码
                </button>
              </div>
              <small>
                验证码重置前一直有效，仅发给可信的 AI。
                {local && "云端 AI 无法直连本机，可下载 .atex 后手动导入。"}
              </small>
            </>
          ) : error ? (
            <>
              <p role="alert">{error}</p>
              <button className="pill" onClick={() => change("PUT")}>
                重试
              </button>
            </>
          ) : (
            <p role="status">{busy ? "正在更新验证码…" : "正在获取验证码…"}</p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
