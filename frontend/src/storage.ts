export type Kind =
  | "neck"
  | "tab"
  | "lyrics"
  | "drill"
  | "strings"
  | "score"
  | "chords"
  | "metronome"
  | "notes";
export type Block = { id: string; kind: Kind; tune?: string; text?: string };
export type Saved = {
  blocks: Block[];
  bpm: number;
  beats: number;
  accent: boolean;
  volume: number;
  chord: string;
  loop: boolean;
};
export const key = "yixian.studio.v1";
export const initial: Saved = {
  blocks: [],
  bpm: 80,
  beats: 4,
  accent: true,
  volume: 0.65,
  chord: "空弦",
  loop: true,
};
export function read(
  boardKey: string,
  song: { bpm: number; beats: number },
): Saved {
  const defaults = { ...initial, bpm: song.bpm, beats: song.beats };
  try {
    const d = JSON.parse(localStorage.getItem(boardKey) || "null");
    if (!d) {
      if (boardKey !== key) return defaults;
      const order = JSON.parse(localStorage.getItem("yixian.layout") || "null");
      const old: Kind[] = ["neck", "tab", "drill", "metronome"];
      // The old song page wrote its default layout even on a passive visit.
      if (
        Array.isArray(order) &&
        order.join() !== "0,1,2,3" &&
        order.every((i) => Number.isInteger(i) && old[i]) &&
        new Set(order).size === order.length
      )
        return {
          ...defaults,
          blocks: order.map((i) => ({ id: "from-" + i, kind: old[i] })),
        };
      return defaults;
    }
    const kinds = [
      "neck",
      "tab",
      "lyrics",
      "drill",
      "strings",
      "score",
      "chords",
      "metronome",
      "notes",
    ];
    return {
      blocks: Array.isArray(d.blocks)
        ? d.blocks
            .filter(
              (b: Block) =>
                b && typeof b.id === "string" && kinds.includes(b.kind),
            )
            .map((b: Block) => ({
              id: b.id,
              kind: b.kind,
              tune: typeof b.tune === "string" ? b.tune : undefined,
              text: typeof b.text === "string" ? b.text : undefined,
            }))
        : [],
      bpm: Number.isFinite(d.bpm)
        ? Math.max(20, Math.min(200, d.bpm))
        : defaults.bpm,
      beats: [2, 3, 4, 6].includes(d.beats) ? d.beats : defaults.beats,
      accent: typeof d.accent === "boolean" ? d.accent : true,
      volume: Number.isFinite(d.volume)
        ? Math.max(0, Math.min(1, d.volume))
        : 0.65,
      chord: typeof d.chord === "string" ? d.chord : "空弦",
      loop: typeof d.loop === "boolean" ? d.loop : true,
    };
  } catch {
    return defaults;
  }
}
