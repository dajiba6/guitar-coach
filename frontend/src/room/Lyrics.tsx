import { memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import type { Song, Step } from "./score";
import type { Player } from "./usePlayer";

type Range = [number, number];

function lyricLines(song: Song) {
  // Keep chord changes on their original beats, even between two syllables.
  let next: number | undefined;
  const lines = song.bars.map((bar) => ({
    cues: bar.filter(
      (step, i) => step.lyric || !i || step.chord !== bar[i - 1].chord,
    ),
    start: bar[0].at,
    first: bar.find((step) => step.lyric)?.at,
    next,
  }));
  for (let i = lines.length - 1; i >= 0; i--) {
    next = lines[i].first ?? next;
    lines[i].next = next;
  }
  return lines;
}

const Line = memo(function Line({
  line,
  index,
  active,
  prompt,
  jump,
}: {
  line: ReturnType<typeof lyricLines>[number];
  index: number;
  active?: Step;
  prompt: string;
  jump: (at: number) => void;
}) {
  const { cues, first, start } = line;
  const current = active
    ? cues.findLast((cue) => cue.at <= active.at)
    : undefined;
  return (
    <div className="sing-line" aria-current={active ? "true" : undefined}>
      <small>{String(index + 1).padStart(2, "0")}</small>
      {first === undefined ? (
        <button className="sing-rest" onClick={() => jump(start)}>
          <b>{(active ?? cues[0]).chord.name}</b>
          {prompt}
        </button>
      ) : (
        <>
          {prompt && <span className="sing-count">{prompt}</span>}
          {cues.map((cue, i) => {
            const chord =
              !i || cues[i - 1].chord !== cue.chord ? cue.chord.name : "";
            return (
              <button
                key={cue.at}
                className={
                  "sing-cue" + (active && cue.at < active.at ? " sung" : "")
                }
                aria-current={cue === current ? "time" : undefined}
                title={`第 ${index + 1} 小节 · ${cue.chord.name} · 点击定位`}
                onClick={() => jump(cue.at)}
              >
                <b>{chord}</b>
                <span>{cue.lyric || "—"}</span>
              </button>
            );
          })}
        </>
      )}
    </div>
  );
});

export function Lyrics({
  song,
  p,
  range,
  setRange,
}: {
  song: Song;
  p: Player;
  range: Range | null;
  setRange: (range: Range | null) => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => lyricLines(song), [song]);
  const index = Math.floor(p.active.at / song.beats);
  const { seek } = p;
  const jump = useCallback(
    (at: number) => {
      const bar = Math.floor(at / song.beats);
      if (range && (bar < range[0] || bar > range[1])) setRange(null);
      seek(at);
    },
    [range, seek, setRange, song],
  );

  useLayoutEffect(() => {
    const el = view.current;
    const row = el?.children[index] as HTMLElement | undefined;
    if (!el || !row) return;
    el.scrollTo({
      top: row.offsetTop + (row.offsetHeight - el.clientHeight) / 2,
      behavior:
        p.running && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "instant",
    });
  }, [index, p.running]);

  const first = lines[0].next;
  const limit = ((range?.[1] ?? lines.length - 1) + 1) * song.beats;
  const next = lines[index].next;
  const wait =
    next !== undefined && next < limit && next > p.beat
      ? Math.ceil(next - p.beat)
      : 0;

  const rows = useMemo(
    () =>
      lines.map((line, i) => {
        const active = i === index;
        const rest =
          line.first !== undefined
            ? ""
            : line.next === undefined
              ? "尾奏"
              : line.next === first
                ? "前奏"
                : "间奏";
        const count = !active
          ? ""
          : p.pre
            ? `预备 ${p.pre} 拍`
            : wait
              ? `还有 ${wait} 拍开唱`
              : "";
        return (
          <Line
            key={i}
            line={line}
            index={i}
            active={active ? p.active : undefined}
            prompt={[rest, count].filter(Boolean).join(" · ")}
            jump={jump}
          />
        );
      }),
    [lines, first, index, p.active, p.pre, wait, jump],
  );
  return (
    <div className="sing-scroll" ref={view} role="group" aria-label="同步歌词">
      {rows}
    </div>
  );
}
