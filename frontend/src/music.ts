export const strings = [40, 45, 50, 55, 59, 64];
export const stringNames = ["E", "A", "D", "G", "B", "e"];
export type Chord = {
  name: string;
  zh: string;
  frets: number[];
  fingers: number[];
  tip: string;
  color: string;
};
export const chords: Chord[] = [
  {
    name: "C",
    zh: "C 大调",
    frets: [-1, 3, 2, 0, 1, 0],
    fingers: [0, 3, 2, 0, 1, 0],
    tip: "食指按 2 弦 1 品，中指按 4 弦 2 品，无名指按 5 弦 3 品。从 5 弦往下扫，避开 6 弦。",
    color: "珊瑚",
  },
  {
    name: "Am",
    zh: "A 小调",
    frets: [-1, 0, 2, 2, 1, 0],
    fingers: [0, 0, 2, 3, 1, 0],
    tip: "从 C 和弦出发，只把无名指移到 3 弦 2 品。指尖立起来，让 1 弦自由发声。",
    color: "杏黄",
  },
  {
    name: "G",
    zh: "G 大调",
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [3, 2, 0, 0, 0, 4],
    tip: "中指按 5 弦 2 品，无名指按 6 弦 3 品，小指按 1 弦 3 品。六根弦都可以弹。",
    color: "薄荷",
  },
  {
    name: "Em",
    zh: "E 小调",
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [0, 2, 3, 0, 0, 0],
    tip: "中指按 5 弦 2 品，无名指按 4 弦 2 品，其余空弦。这是很适合开始的和弦。",
    color: "天空",
  },
  {
    name: "D",
    zh: "D 大调",
    frets: [-1, -1, 0, 2, 3, 2],
    fingers: [0, 0, 0, 1, 3, 2],
    tip: "食指按 3 弦 2 品，中指按 1 弦 2 品，无名指按 2 弦 3 品。从 4 弦开始扫。",
    color: "薰衣草",
  },
  {
    name: "E",
    zh: "E 大调",
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [0, 2, 3, 1, 0, 0],
    tip: "在 Em 上加上食指：3 弦 1 品。注意食指别碰到 2 弦。六根弦都能响。",
    color: "玫瑰",
  },
  {
    name: "A",
    zh: "A 大调",
    frets: [-1, 0, 2, 2, 2, 0],
    fingers: [0, 0, 1, 2, 3, 0],
    tip: "食指、中指、无名指分别按 4、3、2 弦的 2 品。从 5 弦开始，别扫到 6 弦。",
    color: "青柠",
  },
];
export const openChord: Chord = {
  name: "空弦",
  zh: "标准调弦",
  frets: [0, 0, 0, 0, 0, 0],
  fingers: [0, 0, 0, 0, 0, 0],
  tip: "从粗到细：E A D G B e。",
  color: "",
};
export const tunes = [
  {
    id: "star",
    name: "小星星",
    subtitle: "从第一颗音开始",
    notes: [
      1, 1, 5, 5, 6, 6, 5, 0, 4, 4, 3, 3, 2, 2, 1, 0, 5, 5, 4, 4, 3, 3, 2, 0, 5,
      5, 4, 4, 3, 3, 2, 0, 1, 1, 5, 5, 6, 6, 5, 0, 4, 4, 3, 3, 2, 2, 1, 0,
    ],
  },
  {
    id: "joy",
    name: "欢乐颂",
    subtitle: "让旋律一步一步向前",
    notes: [
      3, 3, 4, 5, 5, 4, 3, 2, 1, 1, 2, 3, 3, 2, 2, 0, 3, 3, 4, 5, 5, 4, 3, 2, 1,
      1, 2, 3, 2, 1, 1, 0,
    ],
  },
  {
    id: "scale",
    name: "C 大调音阶",
    subtitle: "听见每一级的距离",
    notes: [1, 2, 3, 4, 5, 6, 7, 8, 8, 7, 6, 5, 4, 3, 2, 1],
  },
];
export const scale = [0, 0, 2, 4, 5, 7, 9, 11, 12];
export function noteMidi(degree: number) {
  return 60 + scale[degree];
}
export function position(midi: number) {
  for (let s = 5; s >= 0; s--) {
    const f = midi - strings[s];
    if (f >= 0 && f <= 4) return { s, f };
  }
  return { s: 5, f: midi - 64 };
}
export function midiName(m: number) {
  return (
    ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][m % 12] +
    (Math.floor(m / 12) - 1)
  );
}
