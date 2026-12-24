import { importer, Settings, model } from "@coderline/alphatab/core";
import { shape, type Step, type Song } from "./score.ts";
import { strings, type Chord } from "../music.ts";

export function read(source: string): Song {
  if (!source.trim() || source.length > 150000)
    throw Error("请粘贴 15 万字以内的 alphaTex 乐谱。");
  if (/\*\s*\d/.test(source)) throw Error("请展开重复音符，逐个写出音符。");
  const reader = new importer.AlphaTexImporter();
  reader.logErrors = false;
  reader.initFromString(source, new Settings());
  let score: model.Score;
  try {
    score = reader.readScore();
  } catch {
    const d = [
      ...reader.lexerDiagnostics.errors,
      ...reader.parserDiagnostics.errors,
      ...reader.semanticDiagnostics.errors,
    ][0];
    throw Error(
      (d?.start ? `第 ${d.start.line} 行第 ${d.start.col} 列 · ` : "") +
        "请检查 alphaTex 语法。 " +
        (d?.message ?? ""),
    );
  }
  const staff = score.tracks[0]?.staves[0];
  if (
    score.tracks.length !== 1 ||
    score.tracks[0].staves.length !== 1 ||
    !staff ||
    staff.tuning.join() !== [...strings].reverse().join() ||
    staff.capo !== 0
  )
    throw Error("请使用单轨、标准调弦的六弦吉他，无变调夹。");
  const first = score.masterBars[0];
  const beats = first.timeSignatureNumerator,
    unit = first.timeSignatureDenominator;
  if (!["2/4", "3/4", "4/4", "6/8"].includes(beats + "/" + unit))
    throw Error("支持 2/4、3/4、4/4 和 6/8 拍。");
  if (
    !score.title.trim() ||
    !/\\tempo\b/i.test(source) ||
    !/\\ts\b/i.test(source)
  )
    throw Error("请写明歌名 \\title、速度 \\tempo 和拍号 \\ts。");
  const bpm = (score.tempo * unit) / 4;
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 200)
    throw Error("每分钟拍数应在 40–200 之间。6/8 按八分音符计拍。");
  const shapes = new Map<string, Chord>();
  // Older arrangements used txt for lyrics. Keep other annotations out of new songs.
  const nativeLyrics = staff.bars.some((bar) =>
    bar.voices[0]?.beats.some((beat) => beat.lyrics?.[0]?.trim()),
  );
  let current: Chord | undefined;
  const bars = staff.bars.map((bar, index) => {
    const error = (message: string) =>
      Error(`第 ${index + 1} 小节 · ${message}`);
    const master = bar.masterBar;
    if (
      bar.voices.length !== 1 ||
      master.isRepeatStart ||
      master.isRepeatEnd ||
      master.alternateEndings ||
      master.isAnacrusis
    )
      throw error("请使用单声部、完整小节，并展开所有反复段落。");
    if (
      master.timeSignatureDenominator !== unit ||
      master.timeSignatureNumerator !== beats ||
      master.tempoAutomations.some((t) => t.value !== score.tempo)
    )
      throw error("请使用固定拍号和速度。");
    let ticks = 0;
    const tickSize = 3840 / unit;
    const steps = bar.voices[0].beats.map((beat): Step => {
      if (beat.chord) {
        const c = beat.chord;
        if (
          c.strings.length !== 6 ||
          !c.strings.some((f) => f >= 0) ||
          c.strings.some((f) => f > 24 || f < -1)
        )
          throw error(`请用 \\chord 定义 ${c.name} 的六根弦（x 或 0–24 品）。`);
        if (!shapes.has(c.name))
          shapes.set(c.name, shape(c.name, [...c.strings].reverse()));
        current = shapes.get(c.name);
      }
      const chord = current;
      if (!chord) throw error('请在首个音符标注和弦，例如 3.5{ch "C"}。');
      const notes = beat.notes.map((n) => {
        const s = n.string - 1;
        if (
          s < 0 ||
          s > 5 ||
          n.fret < 0 ||
          n.fret > 24 ||
          n.isDead ||
          n.isTieDestination
        )
          throw error("请使用 1–6 弦、0–24 品的普通音符。");
        if (chord.frets[s] !== n.fret)
          throw error(
            `${6 - s} 弦 ${n.fret} 品与 ${chord.name} 指法不符，请检查和弦或音符。`,
          );
        if (n.leftHandFinger > 0) chord.fingers[s] = n.leftHandFinger;
        return { s, fret: n.fret, right: "pimac"[n.rightHandFinger] };
      });
      if (new Set(notes.map((n) => n.s)).size !== notes.length)
        throw error("同一拍不能重复拨同一根弦。");
      const direction = beat.brushType || beat.pickStroke;
      if (beat.playbackDuration <= 0) throw error("音符时值必须为正。");
      const at = index * beats + ticks / tickSize;
      ticks += beat.playbackDuration;
      return {
        at,
        length: beat.playbackDuration / tickSize,
        chord,
        notes,
        stroke: direction ? (direction % 2 ? "↑" : "↓") : "",
        lyric:
          (nativeLyrics ? beat.lyrics?.[0] : beat.text)?.trim() || undefined,
      };
    });
    if (ticks !== beats * tickSize)
      throw error(
        `需要 ${beats} 拍，实际为 ${+(ticks / tickSize).toFixed(3)} 拍。`,
      );
    return steps;
  });
  if (!bars.some((b) => b.some((v) => v.notes.length)))
    throw Error("没有可弹奏的音符。");
  return {
    title: score.title,
    bpm,
    beats,
    unit,
    bars,
    hasLyrics: bars.some((bar) => bar.some((step) => step.lyric)),
    shapes: [...shapes.values()],
  };
}
