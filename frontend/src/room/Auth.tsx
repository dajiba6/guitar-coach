import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, LogIn, LogOut, UserRound } from "lucide-react";
import { Agent } from "./Agent";
import { Profile } from "./Profile";
import { Dialog } from "../components/ui/dialog";
import { login, logout, register, type User } from "../auth";

export function Account({
  user,
  flush,
  onAgentClose,
  open,
  onOpenChange,
  onUser,
}: {
  user: User | null;
  flush: (finish?: boolean) => Promise<void>;
  onAgentClose: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUser: (user: User | null) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, expand] = useState(false);
  const [panel, setPanel] = useState<"profile" | "agent" | null>(null);
  const account = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: Event) => {
      if (!account.current?.contains(event.target as Node)) expand(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        expand(false);
        avatar.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  useEffect(() => {
    expand(false);
    setPanel(null);
    setError("");
  }, [user?.id]);

  function show(next: boolean) {
    onOpenChange(next);
    setError("");
    setPassword("");
    if (next) setMode("login");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const next =
        mode === "register"
          ? await register(username.trim(), password)
          : await login(username.trim(), password);
      onUser(next);
      show(false);
      setUsername("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setBusy(true);
    try {
      await flush(true).catch(() => {});
      await logout();
      onUser(null);
    } catch (e) {
      void flush().catch(() => {});
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account" ref={account}>
      {user ? (
        <>
          <button
            className="avatar"
            aria-label={"用户菜单 · " + user.username}
            ref={avatar}
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {user.username[0].toUpperCase()}
          </button>
          {expanded && (
            <div className="account-panel">
              <div className="account-name">{user.username}</div>
              <button
                onClick={() => {
                  avatar.current?.focus();
                  expand(false);
                  setPanel("profile");
                }}
              >
                <UserRound />
                个人信息
              </button>
              <button
                onClick={() => {
                  avatar.current?.focus();
                  expand(false);
                  setPanel("agent");
                }}
              >
                <Bot /> AI Agent
              </button>
              <button disabled={busy} onClick={leave}>
                <LogOut />
                退出
              </button>
              {error && <p role="alert">{error}</p>}
            </div>
          )}
          {panel === "agent" && (
            <Agent
              user={user}
              close={() => {
                setPanel(null);
                onAgentClose();
              }}
            />
          )}
          {panel === "profile" && (
            <Profile user={user} close={() => setPanel(null)} flush={flush} />
          )}
        </>
      ) : (
        <button className="pill" onClick={() => show(true)}>
          <LogIn />
          登录
        </button>
      )}
      <Dialog
        open={open}
        onOpenChange={show}
        title={mode === "login" ? "登录" : "注册"}
        description={
          mode === "login"
            ? "登录后可以保存并查看自己上传的曲目。"
            : "注册用户名和密码，用来隔离不同用户上传的曲目。"
        }
      >
        <form className="y-dialog auth-form" onSubmit={submit}>
          <div className="auth-switch">
            <button
              type="button"
              className={"pill" + (mode === "login" ? " on" : "")}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              登录
            </button>
            <button
              type="button"
              className={"pill" + (mode === "register" ? " on" : "")}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              注册账号
            </button>
          </div>
          <label>
            用户名
            <input
              aria-label="用户名"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={busy}
            />
          </label>
          <label>
            密码
            <input
              aria-label="密码"
              type="password"
              autoComplete={
                mode === "register" ? "new-password" : "current-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
          </label>
          <button
            className="pill primary"
            disabled={busy || !username || !password}
          >
            {busy ? "请稍候…" : mode === "login" ? "确认登录" : "注册并登录"}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </Dialog>
    </div>
  );
}
