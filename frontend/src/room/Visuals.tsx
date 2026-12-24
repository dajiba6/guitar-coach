import { memo, useCallback, useMemo, useEffect, useRef, useState } from "react";
import { ArrowRight, Repeat2, X } from "lucide-react";
import { stringNames, type Chord } from "../music";
import { fretRange, type Song, type Step } from "./score";
import type { Player } from "./usePlayer";

export function Diagram({ chord }: { chord: Chord }) {
  const { start, count } = fretRange([chord], 4);
  return (
    <svg
      className="diagram"
      viewBox="-10 -14 72 70"
      aria-label={chord.name + " 和弦指法"}
      role="img"
    >
      {Array.from({ length: count + 1 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${(i * 52) / count}h55`}
          stroke="currentColor"
          strokeWidth={!i && start === 1 ? 3 : 1}
          opacity={i ? 0.48 : 0.85}
        />
      ))}
      {start > 1 && (
        <text x="-10" y="9" fontSize="9" fill="currentColor">
          {start}
        </text>
      )}
      {chord.frets.map((f, s) => (
        <g key={s} transform={`translate(${11 * s} 0)`}>
          <path d="M0 0v52" stroke="currentColor" opacity=".52" />
          {f < 1 ? (
            <text fontSize="11" textAnchor="middle" y="-4" fill="currentColor">
              {f === 0 ? "○" : "×"}
            </text>
          ) : (
            <g transform={`translate(0 ${((f - start + 0.5) * 52) / count})`}>
              <circle r="5.1" fill="currentColor" />
              <text textAnchor="middle" y="2.7" fontSize="8" fill="white">
                {chord.fingers[s] || ""}
              </text>
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}
const rows = [5, 4, 3, 2, 1, 0];
const pad = (v: number) => String(v).padStart(2, "0");
export function Neck({
  p,
  song,
  range,
}: {
  p: Player;
  song: Song;
  range: [number, number] | null;
}) {
  const { active: v, steps, index } = p;
  const { chord } = v;
  const stop = range ? (range[1] + 1) * song.beats : Infinity;
  const startAt = range ? range[0] * song.beats : 0;
  const order = useMemo(() => {
    const tail = steps.slice(index + 1).filter((n) => n.at < stop);
    return p.repeat
      ? tail.concat(steps.slice(0, index + 1).filter((n) => n.at >= startAt))
      : tail;
  }, [steps, index, p.repeat, startAt, stop]);
  const next = order.find((n) => n.chord !== chord)?.chord;
  const upcoming = order.slice(0, 2);
  const { start, count } = fretRange(next ? [chord, next] : [chord]);
  const left = (f: number) => ((f - start + 0.5) * 100) / count + "%";
  const phase = p.running
    ? Math.min(1, Math.max(0, (p.beat - v.at) / v.length))
    : 0;
  const measure = Math.min(
    song.bars.length,
    Math.floor(v.at / song.beats) + 1,
  );
  const line = song.bars[measure - 1];
  const syllable = line.findLast((step) => step.lyric && step.at <= v.at);
  return (
    <div className="neck">
      <div className="neck-top">
        <span>当前和弦</span>
        <b>{chord.name}</b>
        {next && (
          <>
            <ArrowRight size={17} />
            <span>下一个</span>
            <strong>{next.name}</strong>
          </>
        )}
        <div className="neck-key">
          <i />
          左手按弦
          <i />
          右手拨弦
        </div>
        <small>
          第 {pad(measure)} / {pad(song.bars.length)} 小节
        </small>
      </div>
      <div className="neck-body">
        <div className="wires">
          {Array.from({ length: count }, (_, i) => (
            <div className="fret" key={i}>
              <span>{start + i}</span>
              {[3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(start + i) && (
                <i />
              )}
            </div>
          ))}
        </div>
        {rows.map((s) => {
          const f = chord.frets[s],
            ghost = next?.frets[s] ?? -1;
          const hit = v.notes.find((n) => n.s === s);
          const order = upcoming.findIndex((n) =>
            n.notes.some((k) => k.s === s),
          );
          const light = hit
            ? 1
            : order === 0
              ? 0.43 + 0.32 * phase
              : order === 1
                ? 0.16 + 0.13 * phase
                : 0;
          return (
            <div
              key={s}
              className="neck-row"
              aria-label={`${6 - s} 弦 ${f < 0 ? "不弹" : f + " 品"}${hit ? " 拨弦" : ""}`}
            >
              <span className="tuning">{stringNames[s]}</span>
              <span className="nut-label">
                {f === 0 ? "○" : f === -1 ? "×" : ""}
              </span>
              <div
                key={p.running ? v.at : 0}
                className={
                  "wire " + (p.running && !p.pre && hit ? "vibrate" : "")
                }
                style={{ height: (6 - s) * 0.36 + 0.65 + "px" }}
              >
                <i style={{ opacity: light }} />
              </div>
              <div className="positions">
                {ghost > 0 && ghost !== f && (
                  <i className="finger ghost" style={{ left: left(ghost) }}>
                    {next?.fingers[s] || "•"}
                  </i>
                )}
                {f > 0 && (
                  <i className="finger" style={{ left: left(f) }}>
                    {chord.fingers[s] || "•"}
                  </i>
                )}
              </div>
              <div className="pluck" style={{ opacity: light }}>
                {hit?.right}
              </div>
              <span className="string-no">{6 - s}</span>
            </div>
          );
        })}
        {v.stroke && (
          <div key={v.at} className={"sweep " + (v.stroke === "↑" ? "up" : "")}>
            {v.stroke}
          </div>
        )}
        {p.pre > 0 && <div className="pre">{p.pre}</div>}
      </div>
      {song.hasLyrics && (
        <div className="lyric">
          {line.map((step) => step.lyric && (
            <span key={step.at} aria-current={step === syllable ? "time" : undefined}>
              {step.lyric}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

type Range = [number, number];
const Measure = memo(function Measure({
  bar,
  index,
  beats,
  unit,
  active,
  inRange,
  selecting,
  onPick,
  onChord,
}: {
  bar: Step[];
  index: number;
  beats: number;
  unit: number;
  active?: Step;
  inRange: boolean;
  selecting: boolean;
  onPick: (v: Step) => void;
  onChord: (v: Step) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const current = !!active;
  useEffect(() => {
    if (!current || !ref.current) return;
    const el = ref.current,
      parent = el.parentElement!;
    if (Math.abs(el.offsetTop - parent.scrollTop) > 24)
      parent.scrollTo({ top: el.offsetTop - 10, behavior: "smooth" });
  }, [current]);
  return (
    <div
      ref={ref}
      className={
        "measure " +
        (bar.some((s) => s.stroke) ? "strums " : "") +
        (current ? "now " : "") +
        (inRange ? "chosen" : "")
      }
      style={{
        minWidth: "min(100%, " + Math.max(190, bar.length * 24) + "px)",
      }}
    >
      <span className="bar-no">{pad(index + 1)}</span>
      <div className="tab-staff">
        {rows.map((s) => (
          <i key={s} />
        ))}
      </div>
      {bar.map((v, n) => {
        const name = v.chord.name;
        const duration = unit / v.length;
        const group = unit === 8 ? 3 : 1;
        const connected = (other?: Step) =>
          !!other &&
          unit / other.length >= 8 &&
          Math.floor(other.at / group) === Math.floor(v.at / group);
        const next = bar[n + 1];
        const beam = connected(next)
          ? (1 + next.length / v.length) * 50 + "%"
          : connected(bar[n - 1])
            ? "0"
            : "7px";
        return (
          <div
            key={v.at}
            className={
              "column " +
              (active === v
                ? "is-note"
                : active && v.at < active.at
                  ? "past"
                  : "")
            }
            style={{ flexGrow: v.length / beats, flexBasis: 0 }}
          >
            {(!n || bar[n - 1].chord !== v.chord) && (
              <button
                className="tab-chord"
                title={"练习 " + name}
                onClick={() => (selecting ? onPick(v) : onChord(v))}
              >
                {name}
                <Diagram chord={v.chord} />
              </button>
            )}
            <button
              className="tab-hit"
              aria-label={`第 ${index + 1} 小节第 ${n + 1} 组 ${v.notes.map((k) => 6 - k.s + " 弦 " + k.fret + " 品").join(" ") || "休止"}`}
              onClick={() => onPick(v)}
            >
              {v.notes.map((k) => (
                <span key={k.s} style={{ top: (5 - k.s) * 18 + 5 + "px" }}>
                  {k.fret}
                </span>
              ))}
              {!v.notes.length && <span style={{ top: 50 }}>休</span>}
              <small>{v.stroke}</small>
              {duration >= 2 && (
                <i
                  style={{ width: duration >= 8 ? beam : undefined }}
                  className={
                    "stem " +
                    (duration >= 8 ? "eighth " : "") +
                    (duration >= 16 ? "sixteenth " : "") +
                    (duration === 2 ? "half" : "")
                  }
                />
              )}
              {v.lyric && <em>{v.lyric}</em>}
            </button>
          </div>
        );
      })}
    </div>
  );
});
export const Sheet = memo(function Sheet({
  song,
  active,
  stop,
  seek,
  range,
  setRange,
  onChord,
}: {
  song: Song;
  active: Step;
  stop: Player["stop"];
  seek: Player["seek"];
  range: Range | null;
  setRange: (r: Range | null) => void;
  onChord: (v: Step) => void;
}) {
  const [select, setSelect] = useState(false);
  const [anchor, setAnchor] = useState<number>();
  const measures = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState("");
  const cursor = Math.min(
    song.bars.length - 1,
    Math.floor(active.at / song.beats),
  );
  const pick = useCallback(
    (step: Step) => {
      const i = Math.floor(step.at / song.beats);
      if (select) {
        if (anchor === undefined) {
          setAnchor(i);
          return;
        }
        const first = Math.min(anchor, i);
        setRange([first, Math.max(anchor, i)]);
        seek(first * song.beats);
        setAnchor(undefined);
        setSelect(false);
      } else {
        if (range && (i < range[0] || i > range[1])) setRange(null);
        seek(step.at);
      }
    },
    [anchor, select, range, song, seek, setRange],
  );
  useEffect(() => {
    const el = measures.current;
    if (!el) return;
    const sync = () => {
      const top = el.scrollTop > 4;
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
      setFade((top ? " fade-top" : "") + (bottom ? " fade-bottom" : ""));
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const watch = new ResizeObserver(sync);
    watch.observe(el);
    return () => {
      el.removeEventListener("scroll", sync);
      watch.disconnect();
    };
  }, [song]);
  return (
    <>
      <div className="section-top">
        <span className="muted">
          {song.beats}/{song.unit} 拍 · {song.bars.length} 小节
        </span>
        <button
          className={"pill " + (select || range ? "on" : "")}
          onClick={() => {
            if (range || select) {
              setRange(null);
              setSelect(false);
              setAnchor(undefined);
            } else {
              stop();
              setSelect(true);
            }
          }}
        >
          {range || select ? <X /> : <Repeat2 />}
          {range
            ? `循环 ${range[0] + 1}–${range[1] + 1} 小节`
            : select
              ? anchor === undefined
                ? "请选择起点"
                : "请选择终点"
              : "选段循环"}
        </button>
      </div>
      <div className={"measures" + fade} ref={measures}>
        {song.bars.map((bar, i) => (
          <Measure
            key={i}
            index={i}
            beats={song.beats}
            unit={song.unit}
            bar={bar}
            active={i === cursor ? active : undefined}
            inRange={
              (!!range && i >= range[0] && i <= range[1]) || i === anchor
            }
            selecting={select}
            onPick={pick}
            onChord={onChord}
          />
        ))}
      </div>
    </>
  );
});
