import { useEffect, useState } from "react";
import { ArrowRight, Music2, Trophy } from "lucide-react";
import App from "../App";
import { me, type User } from "../auth";
import { key } from "../storage";
import { Leaderboard } from "./Profile";
import { Account } from "./Auth";
import { usePracticeTime } from "./usePracticeTime";
import { Library, useLibrary } from "./Library";

export default function Room() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [authOpen, setAuthOpen] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [afterLogin, setAfterLogin] = useState<"import" | "ranking" | null>(
    null,
  );
  const lib = useLibrary(user);
  const [paused, setPaused] = useState(0);
  const selected = lib.songs[lib.index] ?? lib.songs[0];
  const flushPractice = usePracticeTime(lib.song ? user?.id : undefined);

  useEffect(() => {
    let cancelled = false;
    const expired = () => setUser(null);
    window.addEventListener("session-expired", expired);
    me()
      .then((current) => {
        if (!cancelled) setUser(current);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => {
      cancelled = true;
      window.removeEventListener("session-expired", expired);
    };
  }, []);

  function boardKey() {
    if (!user) return selected.id === "demo" ? key : key + "." + selected.id;
    return selected.id === "demo"
      ? key + ".u" + user.id
      : key + ".u" + user.id + "." + selected.id;
  }

  return (
    <div className="studio">
      <header className="room-nav room-scope">
        <div>
          <a className="room-logo" href="./">
            <img
              src={new URL("../kama-guitar-logo.png", import.meta.url).href}
              alt=""
            />
            Kama Guitar
          </a>
          <button
            className="pill ranking-button"
            onClick={() => {
              if (user) setRanking(true);
              else {
                setAfterLogin("ranking");
                setAuthOpen(true);
              }
            }}
          >
            <Trophy />
            排行榜
          </button>
          {ranking && user && (
            <Leaderboard
              user={user}
              flush={flushPractice}
              close={() => setRanking(false)}
            />
          )}
          <Library
            lib={lib}
            stop={() => setPaused((i) => i + 1)}
            onNeedLogin={(then) => {
              setAfterLogin(then ?? null);
              setAuthOpen(true);
            }}
          />
          {user !== undefined && (
            <Account
              user={user}
              flush={flushPractice}
              onAgentClose={lib.refresh}
              open={authOpen}
              onUser={(next) => {
                if (next) {
                  if (afterLogin === "ranking") setRanking(true);
                  if (afterLogin === "import") lib.setShow("import");
                  const guest = localStorage.getItem(key);
                  const userKey = key + ".u" + next.id;
                  if (guest && !localStorage.getItem(userKey))
                    localStorage.setItem(userKey, guest);
                } else lib.setShow(null);
                setUser(next);
              }}
              onOpenChange={(open) => {
                setAuthOpen(open);
                if (!open && !user) setAfterLogin(null);
              }}
            />
          )}
        </div>
      </header>
      <main className="room-main">
        {lib.song ? (
          <App
            key={selected.id + (user ? ".u" + user.id : "")}
            song={lib.song}
            paused={paused}
            boardKey={boardKey()}
          />
        ) : (
          <div className="song-picker room-scope">
            <div className="welcome">
              <img
                src={new URL("../guitar-frog.svg", import.meta.url).href}
                alt=""
              />
              <div>
                <h1>今天想弹哪首歌？</h1>
                <p>
                  先选一首歌，再自由组合练习组件。
                  <br />
                  {user === null
                    ? "登录后可以导入并保存自己的曲目。"
                    : "也可以导入 AI 编好的六线谱。"}
                </p>
                <button
                  className="pill primary"
                  disabled={lib.busy}
                  onClick={() => lib.open(lib.index)}
                >
                  {lib.index ? "继续练习 · " + selected.title : "选择示例曲"}
                  <ArrowRight />
                </button>
              </div>
            </div>
            <h2>我的曲库</h2>
            <div className="song-list">
              {lib.songs.map((entry, i) => (
                <button
                  key={entry.id}
                  disabled={lib.busy}
                  onClick={() => lib.open(i)}
                >
                  <span>
                    <Music2 />
                  </span>
                  <strong>{entry.title}</strong>
                  {i === 0 && <small>示例</small>}
                  <ArrowRight />
                </button>
              ))}
            </div>
            {user === null && (
              <p className="guest-hint">
                未登录时只能练习示例曲。
                <button className="text-link" onClick={() => setAuthOpen(true)}>
                  登录或注册
                </button>
                后，上传的曲目会保存在你的账号里。
              </p>
            )}
            {!lib.show && lib.error && <p role="alert">{lib.error}</p>}
            {lib.busy && <p role="status">正在读取乐谱…</p>}
          </div>
        )}
      </main>
    </div>
  );
}
