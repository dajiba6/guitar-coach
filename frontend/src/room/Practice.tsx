import {
  useState,
  useCallback,
  useRef,
  useEffect,
  useLayoutEffect,
} from "react";
import {
  Guitar,
  SlidersHorizontal,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat2,
  Mic2,
  FileUp,
  Timer,
  Volume2,
  RotateCcw,
  Minus,
  Plus,
  ChevronDown,
} from "lucide-react";
import { Dialog } from "../components/ui/dialog";
import { audio } from "../audio";
import { drill, type Song, type Step } from "./score";

import { usePlayer, type Player } from "./usePlayer";
import { Diagram, Neck, Sheet } from "./Visuals";
import { Lyrics } from "./Lyrics";
import "./room.css";

const clock = (beats: number, bpm: number) => {
  const seconds = Math.floor((beats * 60) / bpm);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
};
function Mixer({ p, practice }: { p: Player; practice: boolean }) {
  const [open, setOpen] = useState(false);
  const [voiceName, setVoiceName] = useState("");
  const { mix, setMix } = p;
  useEffect(() => {
    if (!p.voice) setVoiceName("");
  }, [p.voice]);
  return (
    <>
      <button
        disabled={practice}
        aria-pressed={!!p.voice && !!mix.vocal}
        className={p.voice && mix.vocal ? "active" : ""}
        onClick={() =>
          p.voice
            ? setMix({ ...mix, vocal: mix.vocal ? 0 : 0.75 })
            : setOpen(true)
        }
      >
        <Mic2 />
        人声
      </button>
      <button
        className="pill"
        aria-label="混音设置"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal />
        混音
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="混音设置"
        description="人声可选，仅本次练习使用。请选择与编曲速度和段落一致的录音。"
      >
        <div className="y-dialog">
          {(["guitar", "click", "vocal"] as const).map((k, i) => (
            <label className="channel" key={k}>
              {["示范吉他", "节拍器", "人声"][i]}
              <input
                type="range"
                min="0"
                max="1"
                step=".01"
                value={mix[k]}
                onChange={(e) =>
                  setMix({ ...mix, [k]: Number(e.target.value) })
                }
              />
              {Math.round(mix[k] * 100)}%
            </label>
          ))}
          <div className="channel voice-file">
            <span>人声音轨</span>
            <label className="pill">
              <FileUp />
              {voiceName || "选择录音"}
              <input
                hidden
                aria-label="人声音轨"
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setVoiceName(file?.name ?? "");
                  p.attach(file);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {p.voice && (
            <div className="tools">
              <label>
                人声延迟（秒）{" "}
                <input
                  type="number"
                  step=".1"
                  defaultValue={mix.offset}
                  onChange={(e) =>
                    setMix({ ...mix, offset: Number(e.target.value) })
                  }
                />
              </label>
              <button className="pill" onClick={() => p.attach()}>
                移除人声
              </button>
            </div>
          )}
          {p.error && <p role="alert">{p.error}</p>}
        </div>
      </Dialog>
    </>
  );
}
function Transport({
  p,
  song,
  practice,
  range,
}: {
  p: Player;
  song: Song;
  practice: boolean;
  range: [number, number] | null;
}) {
  const length = song.beats * song.bars.length;
  const bar = Math.min(song.bars.length - 1, Math.floor(p.beat / song.beats));
  const at = (ix: number) =>
    p.seek(
      Math.max(
        range?.[0] ?? 0,
        Math.min(range?.[1] ?? song.bars.length - 1, ix),
      ) * song.beats,
    );
  const toggle = (k: "vocal" | "click" | "guitar") =>
    p.setMix({ ...p.mix, [k]: p.mix[k] ? 0 : 0.7 });
  const play = useRef(p.play);
  play.current = p.play;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable='true'], [role='dialog'], .drag-handle",
        )
      )
        return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      play.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="transport">
      <div className="transport-buttons">
        <button aria-label="上一小节" onClick={() => at(bar - 1)}>
          <SkipBack />
        </button>
        <button
          className="go"
          aria-label={p.running ? "暂停跟练" : "播放跟练"}
          onClick={p.play}
        >
          {p.running ? <Pause /> : <Play />}
        </button>
        <button aria-label="下一小节" onClick={() => at(bar + 1)}>
          <SkipForward />
        </button>
      </div>
      <div className="scrub">
        <span>{clock(p.beat, p.bpm)}</span>
        <input
          aria-label="播放位置"
          type="range"
          min={range ? range[0] * song.beats : 0}
          max={range ? (range[1] + 1) * song.beats : length}
          step={0.01}
          value={p.beat}
          onChange={(e) => {
            const to = Number(e.target.value);
            p.seek(
              range && to >= (range[1] + 1) * song.beats
                ? range[0] * song.beats
                : to,
            );
          }}
        />
        <span>{clock(length, p.bpm)}</span>
      </div>
      <div className="transport-tools">
        <button
          className={p.loop || practice || range ? "active" : ""}
          aria-label="整曲循环"
          aria-pressed={p.loop || practice || !!range}
          title="整曲循环"
          disabled={practice || !!range}
          onClick={() => p.setLoop(!p.loop)}
        >
          <Repeat2 />
        </button>
        <label>
          {+(p.bpm / song.bpm).toFixed(2)}×<ChevronDown size={13} />
          <select
            aria-label="播放倍速"
            value={p.bpm}
            onChange={(e) => p.setBpm(Number(e.target.value))}
          >
            {!rates(song.bpm).includes(p.bpm) && (
              <option value={p.bpm}>{p.bpm} BPM</option>
            )}
            {rates(song.bpm).map((rate) => (
              <option key={rate} value={rate}>
                {+(rate / song.bpm).toFixed(2)}×
              </option>
            ))}
          </select>
        </label>
        <i />
        <button
          title="示范吉他"
          aria-pressed={!!p.mix.guitar}
          className={p.mix.guitar ? "active" : ""}
          onClick={() => toggle("guitar")}
        >
          <Guitar />
          吉他
        </button>
        <button
          aria-label="节拍声音"
          aria-pressed={!!p.mix.click}
          className={p.mix.click ? "active" : ""}
          onClick={() => toggle("click")}
        >
          <Timer />
          节拍
        </button>
        <Mixer p={p} practice={practice} />
      </div>
    </div>
  );
}
function rates(bpm: number) {
  return [0.5, 0.75, 1, 1.25, 1.5]
    .map((r) => Math.round(bpm * r))
    .filter((b) => b <= 200);
}

export function Metro({
  p,
  song,
  accompaniment,
}: {
  p: Player;
  song: Song;
  accompaniment?: { active: boolean; beat: number; toggle: () => void };
}) {
  const { mix, setMix, bpm, setBpm } = p;
  const solo = accompaniment?.active ?? p.mode === "click";
  const beats = p.running ? song.beats : p.meter;
  const change = (n: number) =>
    setBpm(Math.min(200, Math.max(40, Math.round(n))));
  return (
    <>
      <div className="section-top">
        <button
          className="muted"
          onClick={() => {
            setBpm(song.bpm);
            p.setMeter(song.beats);
          }}
        >
          <RotateCcw size={14} />
          原速
        </button>
      </div>
      <div className="metro-content">
        <div className="bpm">
          <button aria-label="减速" onClick={() => change(bpm - 1)}>
            <Minus />
          </button>
          <label>
            <input
              aria-label="BPM"
              type="number"
              min={Math.min(40, bpm)}
              max="200"
              key={bpm}
              defaultValue={bpm}
              onBlur={(e) => change(Number(e.target.value) || bpm)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />{" "}
            BPM
          </label>
          <button aria-label="加速" onClick={() => change(bpm + 1)}>
            <Plus />
          </button>
        </div>
        <input
          aria-label="节拍速度"
          type="range"
          min={Math.min(40, bpm)}
          max="200"
          value={bpm}
          onChange={(e) => change(+e.target.value)}
        />
        <div className="tools">
          <select
            aria-label="独立拍号"
            disabled={p.running}
            value={beats}
            onChange={(e) => p.setMeter(+e.target.value)}
          >
            {[2, 3, 4, 6].map((n) => (
              <option value={n} key={n}>
                {n}/{n === 6 ? 8 : 4}
              </option>
            ))}
          </select>
          <div className="pulses">
            {Array.from({ length: beats }, (_, i) => (
              <i
                key={i}
                className={
                  (
                    accompaniment
                      ? solo && i === accompaniment.beat
                      : p.mode !== "idle" && i === p.pulse && !p.pre
                  )
                    ? "lit"
                    : ""
                }
              />
            ))}
          </div>
          <button
            className="pill on"
            onClick={accompaniment?.toggle ?? p.toggleClick}
          >
            {solo ? <Pause /> : <Play />}
            {accompaniment
              ? solo
                ? "暂停节拍"
                : "开始节拍"
              : solo
                ? "停止"
                : "单练"}
          </button>
        </div>
        <div className="tools">
          <label>
            <input
              type="checkbox"
              checked={mix.accent}
              onChange={() => setMix({ ...mix, accent: !mix.accent })}
            />
            首拍重音
          </label>
          <label>
            <input
              type="checkbox"
              checked={mix.count}
              onChange={() => setMix({ ...mix, count: !mix.count })}
            />
            预备四拍
          </label>
        </div>
        <label className="volume">
          <Volume2 size={16} />
          <input
            aria-label="节拍音量"
            type="range"
            min="0"
            max="1"
            step=".01"
            value={mix.click}
            onChange={(e) => setMix({ ...mix, click: +e.target.value })}
          />
        </label>
      </div>
    </>
  );
}
export function usePractice(
  song: Song,
  reveal: (kind: "neck" | "drill") => void,
  initial: { bpm: number; beats: number; accent: boolean },
) {
  const [range, setRange] = useState<[number, number] | null>(null);
  const [drillRange, setDrillRange] = useState<[number, number] | null>(null);
  const [practice, setPractice] = useState<Song>();
  const [list, setList] = useState([song.shapes[0]]);
  const [multiple, setMultiple] = useState(false);
  const anchor = useRef(0);
  const current = practice ?? song;
  const p = usePlayer(
    current,
    practice ? drillRange : range,
    !!practice,
    initial,
  );
  const chord = list[list.length - 1];
  const library = song.shapes;
  const start = useRef(false);
  const pending = useRef<number | undefined>(undefined);
  const hold = useRef<{ block: Element; top: number } | null>(null);
  const remember = (from?: Element | null) => {
    const block =
      from?.closest("[data-block]") ??
      document.querySelector('[data-block="drill"]');
    hold.current = block
      ? { block, top: block.getBoundingClientRect().top }
      : null;
  };
  useLayoutEffect(() => {
    const kept = hold.current;
    hold.current = null;
    if (!kept?.block.isConnected) return;
    const delta = kept.block.getBoundingClientRect().top - kept.top;
    if (Math.abs(delta) > 1) window.scrollBy(0, delta);
  }, [practice]);
  useEffect(() => {
    if (start.current) {
      start.current = false;
      p.play();
    } else if (pending.current !== undefined) {
      p.seek(pending.current);
      pending.current = undefined;
    }
  }, [practice]);
  const { stop, seek } = p;
  const choose = useCallback(
    (step: Step) => {
      stop();
      setList([step.chord]);
      setMultiple(false);
      if (!practice) {
        if (
          range &&
          (step.at < range[0] * song.beats ||
            step.at >= (range[1] + 1) * song.beats)
        )
          setRange(null);
        seek(step.at);
        anchor.current = step.at;
      }
      reveal("drill");
    },
    [practice, song, range, stop, seek, reveal],
  );
  function train(from?: Element | null) {
    void audio.unlock();
    remember(from);
    if (!practice) anchor.current = p.beat;
    p.stop();
    start.current = true;
    setDrillRange(null);
    setPractice(
      drill(
        song,
        list,
        list.every((c) => song.shapes.includes(c)) ? "原曲" : "下扫",
        Math.min(song.bars.length - 1, Math.floor(anchor.current / song.beats)),
      ),
    );
    reveal("neck");
  }
  function back() {
    remember();
    p.stop();
    pending.current = anchor.current;
    setPractice(undefined);
  }
  const controls = (
    <Transport
      p={p}
      song={current}
      practice={!!practice}
      range={practice ? drillRange : range}
    />
  );
  const modules = {
    lyrics: practice ? (
      <p className="lyrics-paused">和弦练习中，回到歌曲后继续跟唱。</p>
    ) : (
      <Lyrics song={song} p={p} range={range} setRange={setRange} />
    ),
    neck: (
      <>
        <Neck p={p} song={current} range={practice ? drillRange : range} />
      </>
    ),
    tab: (
      <Sheet
        key={practice ? "drill" : "song"}
        song={current}
        active={p.active}
        seek={seek}
        stop={stop}
        range={practice ? drillRange : range}
        setRange={practice ? setDrillRange : setRange}
        onChord={choose}
      />
    ),
    drill: (
      <div className="chord-content">
        <div className="lesson">
          <div>
            <Diagram chord={chord} />
            <strong>{chord.name}</strong>
          </div>
          <div>
            <div className="shape-list">
              {library.map((c) => (
                <button
                  key={c.name}
                  aria-pressed={list.includes(c)}
                  onClick={() =>
                    setList((old) =>
                      !multiple
                        ? [c]
                        : old.includes(c)
                          ? old.length > 1
                            ? old.filter((x) => x !== c)
                            : old
                          : [...old, c],
                    )
                  }
                >
                  {c.name}
                </button>
              ))}
            </div>
            <label>
              <input
                type="checkbox"
                checked={multiple}
                onChange={() => {
                  setMultiple(!multiple);
                  setList([chord]);
                }}
              />
              切换练习
            </label>
            <button
              className="pill primary"
              onClick={(e) => train(e.currentTarget)}
            >
              <Play />
              跟练 {list.map((c) => c.name).join(" → ")}
            </button>
          </div>
        </div>
      </div>
    ),
  };
  return { controls, modules, p, practicing: !!practice, back };
}
