import { useEffect, useState, useCallback } from "react";
import {
  LibraryBig,
  Import,
  Copy,
  FileUp,
  Trash2,
  Music2,
  Check,
} from "lucide-react";
import { Dialog } from "../components/ui/dialog";
import { sample, type Song } from "./score";
import { parse } from "./parse";
import {
  deleteSong,
  listSongs,
  migrateLocalSongs,
  saveSong,
  selectSong,
  type SongEntry,
  type User,
} from "../auth";

import { prompt } from "./arrangement";
type Entry = SongEntry;
const demo = { id: "demo", title: "晴空漫步", source: sample };
function newId() {
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}
export function useLibrary(user: User | null | undefined) {
  const [{ songs, index }, setList] = useState({
    songs: [demo] as Entry[],
    index: 0,
  });
  const [song, setSong] = useState<Song>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<"library" | "import" | null>(null);
  const [revision, bump] = useState(0);
  const refresh = useCallback(() => bump((n) => n + 1), []);

  // Merge remote imports without replacing the open song or resetting playback.
  useEffect(() => {
    if (!user) return;
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [user, refresh]);

  useEffect(() => {
    if (!user || busy || !revision) return;
    let cancelled = false;
    listSongs(user.id)
      .then((data) => {
        if (cancelled) return;
        setList((old) => {
          const ids = new Set(old.songs.map((s) => s.id));
          const added = data.songs.filter((s) => !ids.has(s.id));
          return added.length
            ? { ...old, songs: [...old.songs, ...added] }
            : old;
        });
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [user, revision]);

  useEffect(() => {
    let cancel = false;
    if (user === undefined) return;
    setError("");
    if (!user) {
      setBusy(false);
      setShow(null);
      setList({ songs: [demo], index: 0 });
      setSong((open) => (open?.title === demo.title ? open : undefined));
      return;
    }
    setSong(undefined);
    setList({ songs: [demo], index: 0 });
    setBusy(true);
    (async () => {
      try {
        await migrateLocalSongs(user);
        const data = await listSongs(user.id);
        if (cancel) return;
        const entries = [demo, ...data.songs];
        const next = Math.max(
          0,
          entries.findIndex((entry) => entry.id === data.selected),
        );
        setList({ songs: entries, index: next });
        setError("");
      } catch (e) {
        if (!cancel) setError((e as Error).message);
      } finally {
        if (!cancel) setBusy(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [user === undefined ? "wait" : (user?.id ?? "guest")]);

  function apply(entries: Entry[], i: number, score?: Song) {
    setList({ songs: entries, index: i });
    if (score)
      setSong((previous) =>
        entries[i].source === songs[index]?.source
          ? (previous ?? score)
          : score,
      );
    setShow(null);
    setError("");
  }
  async function open(i: number) {
    if (i === index && song) {
      setShow(null);
      return;
    }
    setBusy(true);
    try {
      if (user) await selectSong(songs[i].id);
      apply(songs, i, await parse(songs[i].source));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(i: number) {
    if (!user || i <= 0) return;
    setBusy(true);
    try {
      await deleteSong(songs[i].id);
      apply(
        songs.filter((_, n) => n !== i),
        index - (index > i ? 1 : 0),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(score: Song, source: string) {
    if (!user) return;
    const same = songs.findIndex((e) => e.source === source);
    if (same >= 0) {
      await selectSong(songs[same].id);
      apply(songs, same, score);
      return;
    }
    setBusy(true);
    try {
      const entry = await saveSong({
        id: newId(),
        title: score.title,
        source,
      });
      apply([...songs, entry], songs.length, score);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return {
    songs,
    refresh,
    song,
    index,
    error,
    setError,
    busy,
    show,
    setShow,
    open,
    remove,
    save,
    user,
  };
}

export function Library({
  lib,
  stop,
  onNeedLogin,
}: {
  lib: ReturnType<typeof useLibrary>;
  stop: () => void;
  onNeedLogin: (then?: "import") => void;
}) {
  const {
    songs,
    index,
    error,
    setError,
    busy,
    show,
    setShow,
    open,
    remove,
    save,
  } = lib;
  const [text, setText] = useState("");
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<Song>();
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState(false);
  function change(text: string) {
    setText(text);
    setPreview(undefined);
    setError("");
  }
  async function validate() {
    setChecking(true);
    try {
      setPreview(await parse(text.trim()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }
  function toggle(which: typeof show) {
    stop();
    if (which === "library") lib.refresh();
    if (which === "import" && !lib.user) {
      onNeedLogin("import");
      return;
    }
    setShow(which);
    setError("");
    setCopied(false);
    setFallback(false);
  }
  return (
    <>
      {lib.song && (
        <button className="pill" onClick={() => toggle("library")}>
          <LibraryBig />
          换歌
        </button>
      )}
      <button className="pill primary" onClick={() => toggle("import")}>
        <Import />
        导入编曲
      </button>
      <Dialog
        open={!!show}
        onOpenChange={() => toggle(null)}
        title={show === "library" ? "我的曲库" : "导入编曲"}
        description={
          show === "library"
            ? lib.user
              ? "曲目保存在当前账号。切换歌曲后需重新选择人声文件。"
              : "未登录时只能练习示例曲。登录后可保存自己上传的曲目。"
            : "复制提示词给 AI，把生成的 alphaTex 粘贴到这里，或打开本地乐谱。"
        }
      >
        <div className="y-dialog">
          {show === "library" ? (
            songs.map((s, i) => (
              <div className="entry" key={s.id}>
                <button disabled={busy} onClick={() => open(i)}>
                  <Music2 />
                  {s.title} {!i && <small>示例</small>}
                  {i === index && <Check />}
                </button>
                {i > 0 && i !== index && (
                  <button
                    aria-label={"删除 " + s.title}
                    disabled={busy}
                    onClick={() => {
                      if (confirm("从曲库删除《" + s.title + "》？")) remove(i);
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            ))
          ) : (
            <>
              <div className="tools">
                <button
                  className="pill on"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(prompt);
                      setCopied(true);
                    } catch {
                      setFallback(true);
                    }
                  }}
                >
                  <Copy />
                  {copied ? "已复制" : "复制 AI 编曲提示词"}
                </button>
                <label className="pill">
                  <FileUp />
                  选择乐谱
                  <input
                    hidden
                    type="file"
                    accept=".atex,.alphatex,.txt"
                    disabled={checking}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) change(await file.text());
                    }}
                  />
                </label>
              </div>
              {fallback && (
                <textarea
                  aria-label="请手动复制提示词"
                  readOnly
                  value={prompt}
                  onFocus={(e) => e.target.select()}
                />
              )}
              <textarea
                placeholder={'\\title "我的曲子"\n\\tempo 72\n…'}
                aria-label="alphaTex 乐谱"
                spellCheck={false}
                value={text}
                onChange={(e) => change(e.target.value)}
                disabled={checking}
              />
              {preview && (
                <p className="preview">
                  {preview.title} · {preview.bars.length} 小节 · {preview.beats}
                  /{preview.unit} · {preview.bpm} BPM
                  {preview.hasLyrics ? " · 含同步歌词" : " · 无歌词"}
                  <br />
                  {preview.shapes.map((c) => c.name).join("　")}
                </p>
              )}
              <div className="tools">
                <button disabled={checking} onClick={() => change(sample)}>
                  填入示例
                </button>
                <button
                  className="pill primary"
                  disabled={!text.trim() || checking || busy}
                  onClick={() =>
                    preview ? save(preview, text.trim()) : validate()
                  }
                >
                  {checking
                    ? "正在检查…"
                    : preview
                      ? "保存并选用"
                      : "校验并预览"}
                </button>
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </Dialog>
    </>
  );
}
