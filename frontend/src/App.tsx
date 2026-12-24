import {
  useEffect,
  useCallback,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Plus,
  ArrowLeft,
  Guitar,
  Rows3,
  MicVocal,
  Radio,
  GripVertical,
  Trash2,
  Play,
  Pause,
  ArrowDown,
  ArrowUp,
  Music2,
  AudioLines,
  Timer,
  NotebookPen,
  X,
  Check,
  ChevronDown,
  Headphones,
  RotateCcw,
} from "lucide-react";
import { Dialog } from "./components/ui/dialog";
import { audio } from "./audio";
import {
  chords,
  openChord,
  strings,
  stringNames,
  tunes,
  noteMidi,
  position,
  midiName,
  type Chord,
} from "./music";
import { usePractice, Metro } from "./room/Practice";
import type { Song } from "./room/score";
import { read, type Kind, type Block } from "./storage";
const catalog: {
  kind: Kind;
  name: string;
  desc: string;
  tag: string;
  icon: typeof Music2;
}[] = [
  {
    kind: "neck",
    name: "动态指板",
    desc: "看左右手指法和下一次拨弦提示。",
    tag: "弹奏动画",
    icon: Radio,
  },
  {
    kind: "tab",
    name: "六线谱",
    desc: "按谱跟弹，点击音符定位或选段循环。",
    tag: "整曲 TAB",
    icon: Rows3,
  },
  {
    kind: "lyrics",
    name: "歌词跟练",
    desc: "跟着高亮唱，点歌词跳到对应的拍子。",
    tag: "同步弹唱",
    icon: MicVocal,
  },
  {
    kind: "drill",
    name: "和弦跟练",
    desc: "挑选本曲和弦，练习分解、扫弦和切换。",
    tag: "局部练习",
    icon: Guitar,
  },
  {
    kind: "metronome",
    name: "节拍器",
    desc: "调整速度、重音和预备拍，也可以单独打拍。",
    tag: "节奏练习",
    icon: Timer,
  },

  {
    kind: "strings",
    name: "六弦琴房",
    desc: "指尖拨弦，滑动扫弦。把和弦变成声音。",
    tag: "听见手感",
    icon: AudioLines,
  },
  {
    kind: "score",
    name: "数字简谱",
    desc: "从熟悉的旋律开始，跟着高亮慢慢弹。",
    tag: "一步一音",
    icon: Music2,
  },
  {
    kind: "chords",
    name: "和弦卡片",
    desc: "看指法、听和弦，找到舒服的落指位置。",
    tag: "左手入门",
    icon: Headphones,
  },
  {
    kind: "notes",
    name: "练习手记",
    desc: "记下今天的小进步，或下一次想弹的旋律。",
    tag: "留一点回声",
    icon: NotebookPen,
  },
];
function ChordDiagram({ chord }: { chord: Chord }) {
  return (
    <svg
      className="chord-diagram"
      viewBox="0 0 210 210"
      role="img"
      aria-label={`${chord.name} 指法，6 弦到 1 弦：${chord.frets.map((f, i) => (f < 0 ? "不弹" : f === 0 ? "空弦" : `${f} 品 ${chord.fingers[i]} 指`)).join("，")}`}
    >
      {[0, 1, 2, 3, 4].map((f) => (
        <line
          key={"f" + f}
          x1="29"
          x2="179"
          y1={42 + f * 32}
          y2={42 + f * 32}
          stroke="currentColor"
          strokeWidth={f === 0 ? 5 : 1}
          opacity={f === 0 ? 1 : 0.22}
        />
      ))}
      {chord.frets.map((f, s) => (
        <g key={s}>
          <line
            x1={29 + s * 30}
            x2={29 + s * 30}
            y1="42"
            y2="170"
            stroke="currentColor"
            strokeWidth={1.5 - s * 0.13}
            opacity=".35"
          />
          {f < 1 ? (
            <text
              x={29 + s * 30}
              y="25"
              textAnchor="middle"
              className="fret-open"
            >
              {f < 0 ? "×" : "○"}
            </text>
          ) : (
            <>
              <circle
                cx={29 + s * 30}
                cy={42 + (f - 0.5) * 32}
                r="11"
                fill="currentColor"
              />
              <text
                x={29 + s * 30}
                y={46 + (f - 0.5) * 32}
                textAnchor="middle"
                fill="white"
                fontSize="11"
              >
                {chord.fingers[s]}
              </text>
            </>
          )}
          <text
            x={29 + s * 30}
            y="194"
            textAnchor="middle"
            fontSize="11"
            opacity=".6"
          >
            {6 - s}
          </text>
        </g>
      ))}
      {[1, 2, 3, 4].map((f) => (
        <text
          key={f}
          x="10"
          y={47 + (f - 0.5) * 32}
          fontSize="10"
          opacity=".45"
        >
          {f}
        </text>
      ))}
    </svg>
  );
}
function SortableBlock({
  block,
  children,
  remove,
  index,
}: {
  block: Block;
  children: ReactNode;
  remove: () => void;
  index: number;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });
  const meta = catalog.find((c) => c.kind === block.kind)!;
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`block block-${block.kind} ${isDragging ? "dragging" : ""}`}
      data-block={block.kind}
    >
      <div className="block-toolbar">
        <span className="block-number">
          {String(index + 1).padStart(2, "0")}
        </span>
        <meta.icon size={15} />
        <h2>{meta.name}</h2>
        <div className="block-tools">
          <button
            className="icon-button drag-handle"
            aria-label={`拖动${meta.name}，也可按空格后用方向键排序`}
            title="拖动排序 · 键盘空格与方向键"
            {...attributes}
            {...listeners}
          >
            <GripVertical size={18} />
          </button>
          <button
            className="icon-button delete-button"
            aria-label={`删除${meta.name}`}
            onClick={remove}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      {children}
    </article>
  );
}
function Insert({
  index,
  onClick,
  empty = false,
}: {
  index: number;
  onClick: (i: number) => void;
  empty?: boolean;
}) {
  return (
    <div className={`insert-zone ${empty ? "empty-insert" : ""}`}>
      <div className="insert-rule" />
      <button
        onClick={() => onClick(index)}
        className="insert-button"
        aria-label={`在第 ${index + 1} 个位置添加组件`}
      >
        <Plus size={16} />
        <span>添加组件</span>
      </button>
      <div className="insert-rule" />
    </div>
  );
}
export default function App({
  song,
  boardKey,
  paused,
}: {
  song: Song;
  boardKey: string;
  paused: number;
}) {
  const [saved, setSaved] = useState(() => read(boardKey, song));
  const reveal = useCallback((kind: "drill" | "neck") => {
    setSaved((old) =>
      old.blocks.some((b) => b.kind === kind)
        ? old
        : { ...old, blocks: [...old.blocks, { id: kind, kind }] },
    );
  }, []);
  const practice = usePractice(song, reveal, saved);
  const player = practice.p;
  const hasSongBlock = saved.blocks.some((b) =>
    ["neck", "tab", "lyrics", "drill"].includes(b.kind),
  );

  const [picker, setPicker] = useState<number | null>(null);
  const [metro, setMetro] = useState(false);
  const [track, setTrack] = useState<{ blockId: string; tune: string } | null>(
    null,
  );
  const loop = saved.loop;
  const [beat, setBeat] = useState(-1);
  const [step, setStep] = useState(-1);
  const [ring, setRing] = useState({ s: -1, f: 0, nonce: 0 });
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState(false);
  const sweepLast = useRef<Record<string, number>>({});
  const current = useRef({
    saved,
    metro,
    track,
    loop,
    clickVolume: player.mix.click,
  });
  current.current = {
    saved,
    metro,
    track,
    loop,
    clickVolume: player.mix.click,
  };
  const pulse = (s: number, f = 0) =>
    setRing((r) => ({ s, f, nonce: r.nonce + 1 }));
  const running = metro || !!track;
  const chord = chords.find((c) => c.name === saved.chord) || openChord;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  useEffect(() => {
    try {
      localStorage.setItem(boardKey, JSON.stringify(saved));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
    audio.volume(saved.volume);
  }, [saved, boardKey]);
  useEffect(() => {
    player.stop();
    setTrack(null);
    setMetro(false);
  }, [paused]);
  useEffect(() => {
    if (player.mode !== "idle") {
      setTrack(null);
      setMetro(false);
    }
  }, [player.mode]);
  useEffect(() => {
    if (!hasSongBlock && player.running) player.stop();
  }, [hasSongBlock, player.running]);
  useEffect(() => {
    setSaved((old) =>
      old.bpm === player.bpm &&
      old.beats === player.meter &&
      old.accent === player.mix.accent
        ? old
        : {
            ...old,
            bpm: player.bpm,
            beats: player.meter,
            accent: player.mix.accent,
          },
    );
  }, [player.bpm, player.meter, player.mix.accent]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 2500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!metro && !track) {
      setBeat(-1);
      setStep(-1);
      return;
    }
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let clickBus: GainNode | undefined;
    let next = 0;
    let count = 0;
    audio
      .unlock()
      .then((ctx) => {
        if (cancelled) return;
        clickBus = audio.channel();
        next = ctx.currentTime + 0.05;
        const schedule = () => {
          if (clickBus) clickBus.gain.value = current.current.clickVolume;
          while (next < ctx.currentTime + 0.1) {
            const { saved: s, metro: m, track: t, loop: l } = current.current;
            const time = next;
            const n = count;
            const tune = tunes.find((x) => x.id === t?.tune) || tunes[0];
            const index = n % tune.notes.length;
            const degree = tune.notes[index];
            if (m) audio.click(s.accent && n % s.beats === 0, time, clickBus);
            if (t && degree && (l || n < tune.notes.length))
              audio.pluck(noteMidi(degree), time, 0.6);
            const timer = setTimeout(
              () => {
                timers.delete(timer);
                if (cancelled) return;
                setBeat(n % s.beats);
                if (t && (l || n < tune.notes.length)) {
                  setStep(index);
                  if (degree) {
                    const p = position(noteMidi(degree));
                    pulse(p.s, p.f);
                  }
                  if (!l && index === tune.notes.length - 1)
                    setTimeout(
                      () => {
                        if (!cancelled) setTrack(null);
                      },
                      Math.max(0, 60000 / s.bpm - 20),
                    );
                }
              },
              Math.max(0, (time - ctx.currentTime) * 1000),
            );
            timers.add(timer);
            next += 60 / s.bpm;
            count++;
          }
        };
        schedule();
        interval = setInterval(schedule, 25);
      })
      .catch(() => {
        setNotice("声音未能启动，请再次点击播放");
        setMetro(false);
        setTrack(null);
      });
    return () => {
      cancelled = true;
      clickBus?.disconnect();
      if (interval) clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, [running, track?.blockId, track?.tune]);
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) {
        setMetro(false);
        setTrack(null);
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  const update = (data: Partial<typeof saved>) => {
    if (data.bpm !== undefined) player.setBpm(data.bpm);
    if (data.beats !== undefined) player.setMeter(data.beats);
    if (data.accent !== undefined)
      player.setMix({ ...player.mix, accent: data.accent });
    setSaved((s) => ({ ...s, ...data }));
  };
  const patch = (id: string, data: Partial<Block>) =>
    setSaved((s) => ({
      ...s,
      blocks: s.blocks.map((b) => (b.id === id ? { ...b, ...data } : b)),
    }));
  const add = (kind: Kind) => {
    // Plain HTTP on a Tailscale IP may lack randomUUID.
    const id =
      crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    const b: Block = { id, kind };
    setSaved((s) => {
      const blocks = [...s.blocks];
      blocks.splice(picker ?? blocks.length, 0, b);
      return { ...s, blocks };
    });
    setPicker(null);
    setNotice(`已添加${catalog.find((c) => c.kind === kind)!.name}`);
  };
  const remove = (b: Block) => {
    setSaved((s) => ({ ...s, blocks: s.blocks.filter((x) => x.id !== b.id) }));
    if (track?.blockId === b.id) setTrack(null);
    if (
      b.kind === "metronome" &&
      saved.blocks.filter((x) => x.kind === "metronome").length === 1
    ) {
      setMetro(false);
      if (player.mode === "click") player.stop();
    }
    setNotice("组件已移除");
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id)
      setSaved((s) => ({
        ...s,
        blocks: arrayMove(
          s.blocks,
          s.blocks.findIndex((b) => b.id === active.id),
          s.blocks.findIndex((b) => b.id === over.id),
        ),
      }));
  };
  const playString = async (s: number, f: number) => {
    if (f < 0) return;
    await audio.unlock();
    audio.pluck(strings[s] + f);
    pulse(s, f);
  };
  const strum = async (up = false) => {
    await audio.unlock();
    audio.strum(chord, up, (s) => pulse(s, chord.frets[s]));
  };
  const playDegree = async (d: number) => {
    if (!d) return;
    await audio.unlock();
    audio.pluck(noteMidi(d));
    const p = position(noteMidi(d));
    pulse(p.s, p.f);
  };
  const changeChord = (name: string) => {
    update({ chord: name });
    setNotice(
      `${name === "空弦" ? "已切换标准空弦" : name + " 指法已同步到六弦琴房"}`,
    );
  };
  function renderStrings(b: Block) {
    const frets = chord.frets.map((f, s) =>
      track && ring.s === s ? ring.f : f,
    );
    const sweep = (e: PointerEvent<HTMLDivElement>) => {
      if (!e.buttons) return;
      const rows = Array.from(e.currentTarget.querySelectorAll(".string-row"));
      const hit = rows.findIndex((row) => {
        const r = row.getBoundingClientRect();
        return e.clientY >= r.top && e.clientY < r.bottom;
      });
      if (hit < 0) return;
      const prev = sweepLast.current[b.id] ?? -1;
      if (prev !== hit) {
        sweepLast.current[b.id] = hit;
        const direction = hit > prev ? 1 : -1;
        for (
          let s = prev < 0 ? hit : prev + direction;
          direction > 0 ? s <= hit : s >= hit;
          s += direction
        )
          void playString(s, frets[s]);
      }
    };
    return (
      <div className="guitar-layout">
        <div className="widget-intro">
          <span className="eyebrow">TOUCH THE STRINGS</span>
          <h3>
            拨一下，
            <br />
            听见此刻。
          </h3>
          <p>
            点按单弦，或在六根弦上滑动扫弦。
            <br />
            上方是粗弦，声音从这里开始。
          </p>
          <label className="select-wrap">
            当前指法
            <select
              aria-label="琴弦指法"
              value={chord.name}
              onChange={(e) => changeChord(e.target.value)}
            >
              <option>空弦</option>
              {chords.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <div className="strum-controls">
            <button className="soft-button" onClick={() => strum()}>
              <ArrowDown size={16} />
              下扫
            </button>
            <button className="soft-button" onClick={() => strum(true)}>
              <ArrowUp size={16} />
              上扫
            </button>
          </div>
        </div>
        <div className="string-instrument">
          <div className="instrument-caption">
            <span>6 弦 · 低音</span>
            <span>
              {track
                ? "简谱跟拍 · 指引当前品位"
                : chord.name === "空弦"
                  ? "标准调弦 EADGBe"
                  : chord.name + " 和弦"}
            </span>
          </div>
          <div
            className="string-bed"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              sweepLast.current[b.id] = -1;
              sweep(e);
            }}
            onPointerMove={sweep}
            onPointerUp={() => {
              sweepLast.current[b.id] = -1;
            }}
            onPointerCancel={() => {
              sweepLast.current[b.id] = -1;
            }}
          >
            {strings.map((_, s) => (
              <button
                key={s}
                aria-label={`弹第 ${6 - s} 弦 ${frets[s] < 0 ? "不弹" : midiName(strings[s] + frets[s])}`}
                disabled={frets[s] < 0}
                className={`string-row ${ring.s === s ? "ringing" : ""} ${frets[s] < 0 ? "muted" : ""}`}
                onClick={(e) => {
                  if (e.detail === 0) void playString(s, frets[s]);
                }}
              >
                <span className="string-index">{6 - s}</span>
                <span className="string-note">{stringNames[s]}</span>
                <span
                  className="wire"
                  style={{ height: Math.max(1, 3.2 - s * 0.42) }}
                  key={ring.s === s ? ring.nonce : 0}
                />
                <span className="fret-pill">
                  {frets[s] < 0
                    ? "×"
                    : frets[s] === 0
                      ? "空弦"
                      : `${frets[s]} 品`}
                </span>
              </button>
            ))}
          </div>
          <div className="instrument-caption bottom">
            <span>1 弦 · 高音</span>
            <span>
              <span className="tiny-dot" /> 支持触摸滑扫
            </span>
          </div>
        </div>
      </div>
    );
  }
  function renderScore(b: Block) {
    const tune = tunes.find((t) => t.id === b.tune) || tunes[0];
    const playing = track?.blockId === b.id;
    const note = playing ? tune.notes[step] : undefined;
    const p = note ? position(noteMidi(note)) : undefined;
    return (
      <div className="score-layout">
        <div className="score-top">
          <div>
            <span className="eyebrow">ONE NOTE AT A TIME</span>
            <h3>
              {tune.name}
              <span className="score-key">1 = C</span>
            </h3>
            <p>{tune.subtitle} · 每格一拍，0 为休止</p>
          </div>
          <select
            aria-label="选择简谱"
            value={tune.id}
            onChange={(e) => {
              patch(b.id, { tune: e.target.value });
              if (playing) setTrack(null);
            }}
          >
            {tunes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="score-notes">
          {tune.notes.map((d, i) => (
            <button
              key={i}
              className={`score-note ${playing && step === i ? "active" : ""} ${i % 4 === 3 ? "bar-end" : ""} ${d === 0 ? "rest" : ""}`}
              aria-label={`第 ${i + 1} 拍 ${d === 0 ? "休止" : d === 8 ? "高音 1" : d}`}
              aria-current={playing && step === i ? "step" : undefined}
              onClick={() => playDegree(d)}
            >
              <span className="octave-dot">{d === 8 ? "•" : ""}</span>
              <span>{d === 8 ? 1 : d}</span>
              <span className="note-count">{(i % 4) + 1}</span>
            </button>
          ))}
        </div>
        <div className="score-footer">
          <div className="inline-controls">
            <button
              className="primary-button"
              onClick={() => {
                player.stop();
                setTrack(playing ? null : { blockId: b.id, tune: tune.id });
              }}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}{" "}
              {playing ? "暂停" : "跟着弹"}
            </button>
            <button
              className={`soft-button ${loop ? "selected" : ""}`}
              aria-pressed={loop}
              onClick={() => update({ loop: !loop })}
            >
              <RotateCcw size={14} />
              循环
            </button>
            <label className="tempo-small">
              <input
                aria-label="简谱速度"
                type="number"
                min="40"
                max="200"
                value={saved.bpm}
                onChange={(e) =>
                  update({
                    bpm: Math.max(
                      40,
                      Math.min(200, Number(e.target.value) || 40),
                    ),
                  })
                }
              />{" "}
              BPM
            </label>
          </div>
          <span className="follow-hint">
            {p
              ? `${6 - p.s} 弦 · ${p.f === 0 ? "空弦" : p.f + " 品"} · ${midiName(noteMidi(note!))}`
              : playing
                ? "休止 · 给旋律一点呼吸"
                : "点数字试听 · 播放时联动琴弦"}
          </span>
        </div>
      </div>
    );
  }
  function renderChords() {
    const c = chord.name === "空弦" ? chords[0] : chord;
    return (
      <div className="chords-layout">
        <div className="chord-side">
          <span className="eyebrow">MAKE YOUR FIRST CHORD</span>
          <h3>
            让指尖，
            <br />
            慢慢找到位置。
          </h3>
          <div className="chord-options">
            {chords.map((x) => (
              <button
                key={x.name}
                className={c.name === x.name ? "active" : ""}
                aria-pressed={c.name === x.name}
                onClick={() => changeChord(x.name)}
              >
                {x.name}
              </button>
            ))}
          </div>
          <p>
            1 食指 · 2 中指 · 3 无名指 · 4 小指
            <br />○ 空弦 · × 不弹 · 图下数字为弦号
          </p>
        </div>
        <div className="chord-display">
          <div className="chord-label">
            <strong>{c.name}</strong>
            <span>{c.zh}</span>
          </div>
          <ChordDiagram chord={c} />
        </div>
        <div className="chord-lesson">
          <span className="mini-label">给左手的小提示</span>
          <p>{c.tip}</p>
          <p className="quiet-tip">
            按在品丝后方，靠近但不要压住品丝。逐根拨响，检查有没有闷音。
          </p>
          <button
            className="dark-button"
            onClick={async () => {
              changeChord(c.name);
              await audio.unlock();
              audio.strum(c, false, (s) => pulse(s, c.frets[s]));
            }}
          >
            <Play size={15} />
            听听 {c.name}
          </button>
          <span className="link-hint">指法会同步到六弦琴房 ↗</span>
        </div>
      </div>
    );
  }
  return (
    <div className="app-shell">
      <div className="room-scope board-player">
        <div className="board-title">
          <h1 title={song.title}>{song.title}</h1>
          {practice.practicing && (
            <button className="pill on" onClick={practice.back}>
              <ArrowLeft />
              回到歌曲
            </button>
          )}
          {saveError && (
            <button
              className="save-error"
              role="alert"
              onClick={() => setSaveError(false)}
            >
              保存失败
            </button>
          )}
          {player.error && (
            <button
              className="save-error"
              role="alert"
              onClick={() => player.setError("")}
            >
              {player.error}
            </button>
          )}
        </div>
        {hasSongBlock && practice.controls}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={saved.blocks.map((b) => b.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="board" aria-label="我的练习面板">
            {saved.blocks.length === 0 ? (
              <>
                <section className="empty-board">
                  <img
                    src={new URL("./guitar-frog.svg", import.meta.url).href}
                    alt=""
                  />
                  <div>
                    <h2>为这首歌添加练习组件</h2>
                    <p>
                      {song.hasLyrics
                        ? "可以先加歌词跟练，再加六线谱。"
                        : "可以先加动态指板，再加六线谱。"}
                      <br />
                      随时拖动排序，练习内容自动保存。
                    </p>
                    <button
                      className="primary-button"
                      aria-label="添加第一个练习组件"
                      onClick={() => setPicker(0)}
                    >
                      <Plus size={20} /> 添加第一个练习组件
                    </button>
                  </div>
                </section>
                <h2 className="quick-title">快速添加</h2>
                <div className="quick-list">
                  {catalog
                    .filter((c) =>
                      (c.kind === "lyrics" && song.hasLyrics) ||
                      ["neck", "tab", "drill", "metronome", "notes"].includes(c.kind),
                    )
                    .map(({ kind, name, icon: Icon }) => (
                      <button
                        key={kind}
                        className={`quick picker-${kind}`}
                        onClick={() => add(kind)}
                      >
                        <Icon size={24} />
                        {name}
                        <Plus size={16} />
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <>
                {saved.blocks.map((b, i) => (
                  <div key={b.id} className="block-slot">
                    <Insert index={i} onClick={setPicker} />
                    <SortableBlock block={b} index={i} remove={() => remove(b)}>
                      {b.kind === "strings" ? (
                        renderStrings(b)
                      ) : b.kind === "score" ? (
                        renderScore(b)
                      ) : b.kind === "chords" ? (
                        renderChords()
                      ) : b.kind === "metronome" ? (
                        <div className="room-scope song-module">
                          <Metro
                            p={player}
                            song={song}
                            accompaniment={
                              running
                                ? {
                                    active: metro,
                                    beat,
                                    toggle: () => setMetro(!metro),
                                  }
                                : undefined
                            }
                          />
                        </div>
                      ) : b.kind !== "notes" ? (
                        <div className="room-scope song-module">
                          {practice.modules[b.kind]}
                        </div>
                      ) : (
                        <div className="notes-layout">
                          <div>
                            <span className="eyebrow">A LITTLE PROGRESS</span>
                            <h3>留住今天的回声。</h3>
                            <p>哪怕只让一个音更清楚。</p>
                          </div>
                          <textarea
                            aria-label="练习手记"
                            placeholder="今天想练什么？有什么小进步？"
                            value={b.text || ""}
                            onChange={(e) =>
                              patch(b.id, { text: e.target.value })
                            }
                          />
                        </div>
                      )}
                    </SortableBlock>
                  </div>
                ))}
                <Insert index={saved.blocks.length} onClick={setPicker} />
              </>
            )}
          </div>
        </SortableContext>
      </DndContext>
      <footer className="page-footer">
        <span>Kama Guitar</span>
        <span>不急着熟练，先享受声音。</span>
        <span>MADE FOR YOUR OWN TEMPO</span>
      </footer>

      <Dialog
        open={picker !== null}
        onOpenChange={(v) => {
          if (!v) setPicker(null);
        }}
        title="给练习加一点什么？"
        description="任选一个，插在这里。每种组件都可以重复添加。"
      >
        <div className="picker-grid">
          {catalog.filter((c) => c.kind !== "lyrics" || song.hasLyrics).map((c) => (
            <button
              className={`picker-card picker-${c.kind}`}
              key={c.kind}
              onClick={() => add(c.kind)}
            >
              <span className="picker-icon">
                <c.icon size={24} strokeWidth={1.5} />
              </span>
              <span className="picker-tag">{c.tag}</span>
              <strong>{c.name}</strong>
              <p>{c.desc}</p>
              <span className="picker-plus">
                <Plus size={18} />
              </span>
            </button>
          ))}
        </div>
        <div className="picker-footer">
          <GripVertical size={14} />
          添加后，抓住组件右上角的把手即可排序。
        </div>
      </Dialog>
      {notice && (
        <div className="toast" role="status">
          <Check size={15} />
          {notice}
          <button aria-label="关闭提示" onClick={() => setNotice("")}>
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
