import { chords, type Chord } from "../music.ts";
export type Note = { s: number; fret: number; right?: string };
export type Stroke = "↑" | "↓" | "";
export type Step = {
  at: number;
  length: number;
  chord: Chord;
  notes: Note[];
  stroke: Stroke;
  lyric?: string;
};
export type Song = {
  title: string;
  bpm: number;
  beats: number;
  unit: number;
  bars: Step[][];
  hasLyrics: boolean;
  shapes: Chord[];
};
export const sample = String.raw`\title "晴空漫步"
\tempo 72
\chord "C" 0 1 0 2 3 x
\chord "Am" 0 1 2 2 0 x
\chord "Em" 0 0 0 2 2 0
\chord "G" 3 0 0 0 2 3
.
\ts 4 4
:8 3.5{ch "C" lyrics "风"} 0.3{lyrics "吹"} 1.2{lyrics "过"} 0.1 1.2{lyrics "街"} 0.3{lyrics "角"} 1.2 0.1 |
:8 0.5{ch "Am" lyrics "树"} 2.3{lyrics "影"} 1.2{lyrics "在"} 0.1 1.2{lyrics "奔"} 2.3{lyrics "跑"} 1.2 0.1 |
:8 0.6{ch "Em" lyrics "我"} 0.3{lyrics "跟"} 0.2{lyrics "着"} 0.1{lyrics "脚"} 0.2{lyrics "步"} 0.3{lyrics "轻"} 0.2{lyrics "轻"} 0.1{lyrics "哼"} |
:8 3.6{ch "G"} 0.3 0.2 3.1 0.2 0.3 0.2 3.1 |
:4 (3.5 2.4 0.3 1.2 0.1){ch "C" bd lyrics "晴"} (0.3 1.2 0.1){bu lyrics "空"} (3.5 2.4 0.3 1.2 0.1){bd lyrics "漫"} (0.3 1.2 0.1){bu lyrics "步"} |
:4 (0.5 2.4 2.3 1.2 0.1){ch "Am" bd lyrics "一"} (2.3 1.2 0.1){bu lyrics "路"} (0.5 2.4 2.3 1.2 0.1){bd lyrics "欢"} (2.3 1.2 0.1){bu lyrics "笑"} |
:4 (3.6 2.5 0.4 0.3 0.2 3.1){ch "G" bd lyrics "向"} (0.3 0.2 3.1){bu lyrics "着"} (3.6 2.5 0.4 0.3 0.2 3.1){bd lyrics "远"} (0.3 0.2 3.1){bu lyrics "方"} |
:2 (3.5 2.4 0.3 1.2 0.1){ch "C" bd lyrics "出"} (3.5 2.4 0.3 1.2 0.1){bd lyrics "发"}`;

export function shape(name: string, frets: number[]): Chord {
  const known = chords.find((c) => c.frets.join() === frets.join());
  if (known) return { ...known, name, fingers: [...known.fingers] };
  // Keep unknown fingers unlabelled instead of inventing a fingering.
  return {
    name,
    frets,
    fingers: frets.map(() => 0),
    zh: "",
    color: "",
    tip: "按品位落指，逐根试听。",
  };
}
export function fretRange(list: Chord[], min = 5) {
  const nums = list.flatMap((c) => c.frets).filter((f) => f > 0);
  const start = Math.min(Math.max(1, Math.max(...nums) - min + 1), ...nums);
  return { start, count: Math.max(min, Math.max(...nums) - start + 1) };
}
export const patterns = ["原曲", "逐弦", "分解", "下扫", "上下扫"] as const;
export type Pattern = (typeof patterns)[number];
export function drill(
  song: Song,
  list: Chord[],
  mode: Pattern,
  bar: number,
): Song {
  const bars = list.map((chord, barIndex) => {
    let at = barIndex * song.beats;
    const fretted = chord.frets.flatMap((fret, s) =>
      fret >= 0 ? [{ s, fret }] : [],
    );
    if (mode === "原曲") {
      const original = song.bars[bar].filter((v) => v.chord === chord);
      const steps = original.length
        ? original
        : song.bars
            .find((b) => b.some((v) => v.chord === chord))!
            .filter((v) => v.chord === chord);
      const scale = song.beats / steps.reduce((sum, v) => sum + v.length, 0);
      return steps.map((v) => {
        const length = v.length * scale;
        const step = { ...v, lyric: undefined, at, length };
        at += length;
        return step;
      });
    }
    const plan =
      mode === "逐弦"
        ? fretted
        : mode === "分解"
          ? [
              fretted[0],
              ...[3, 2, 1, 2, 3, 2, 1].map((i) => fretted.at(-i) ?? fretted[0]),
            ]
          : Array(song.beats).fill(null);
    return plan.map((note, i): Step => {
      const length = song.beats / plan.length;
      const step: Step = {
        at,
        chord,
        length,
        notes: note ? [note] : fretted,
        stroke: note ? "" : mode === "上下扫" && i % 2 ? "↑" : "↓",
      };
      at += length;
      return step;
    });
  });
  return { ...song, bars, shapes: list, hasLyrics: false };
}
