import { strings, type Chord } from "./music";

let ctx: AudioContext | undefined;
let master: GainNode;
let analyser: AnalyserNode;
let level = 0.65;
let loading: Promise<void> | undefined;
const samples = new Map<number, AudioBuffer>();
const SAMPLE_LOW = 40;
const SAMPLE_HIGH = 83;

async function loadSamples(context: AudioContext) {
  const base = import.meta.env.BASE_URL;
  await Promise.all(
    Array.from({ length: SAMPLE_HIGH - SAMPLE_LOW + 1 }, async (_, i) => {
      const midi = SAMPLE_LOW + i;
      const res = await fetch(`${base}guitar/${midi}.mp3`);
      if (!res.ok) return;
      const raw = await res.arrayBuffer();
      samples.set(midi, await context.decodeAudioData(raw.slice(0)));
    }),
  );
  if (!samples.size) throw new Error("吉他采样未能加载");
}

function nearestSample(midi: number) {
  const rounded = Math.round(midi);
  if (samples.has(rounded)) return rounded;
  let best = 0;
  let dist = Infinity;
  for (const note of samples.keys()) {
    const gap = Math.abs(note - midi);
    if (gap < dist) {
      best = note;
      dist = gap;
    }
  }
  return best;
}

export const audio = {
  async unlock() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = level;
      analyser = ctx.createAnalyser();
      master.connect(analyser);
      analyser.connect(ctx.destination);
    }
    if (ctx.state === "suspended") await ctx.resume();
    loading ??= loadSamples(ctx);
    await loading;
    return ctx;
  },
  volume(v: number) {
    level = v;
    if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.025);
  },
  channel() {
    const bus = ctx!.createGain();
    bus.connect(master);
    return bus;
  },
  get context() {
    return ctx;
  },
  get analyser() {
    return analyser;
  },
  pluck(midi: number, when?: number, strength = 0.7, bus?: AudioNode) {
    if (!ctx || !samples.size) return;
    const sourceMidi = nearestSample(midi);
    const buffer = samples.get(sourceMidi);
    if (!buffer) return;
    const at = when ?? ctx.currentTime;
    const rate = Math.pow(2, (midi - sourceMidi) / 12);
    const duration = buffer.duration / rate;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const g = ctx.createGain();
    const peak = Math.min(1, strength * 0.72);
    g.gain.setValueAtTime(peak, at);
    g.gain.setValueAtTime(peak, at + Math.max(0.02, duration - 0.04));
    g.gain.linearRampToValueAtTime(0.0001, at + duration);
    source.connect(g);
    g.connect(bus ?? master);
    source.start(at);
    source.stop(at + duration);
    source.onended = () => {
      source.disconnect();
      g.disconnect();
    };
  },
  click(accent: boolean, when: number, bus?: AudioNode) {
    if (!ctx) return;
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.value = accent ? 1300 : 850;
    g.gain.setValueAtTime(0.16, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
    o.connect(g);
    g.connect(bus ?? master);
    o.start(when);
    o.stop(when + 0.05);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
  },
  strum(chord: Chord, up = false, onNote?: (s: number) => void) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const order = up ? [5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5];
    order.forEach((s, i) => {
      if (chord.frets[s] < 0) return;
      this.pluck(strings[s] + chord.frets[s], t + i * 0.034);
      setTimeout(() => onNote?.(s), i * 34);
    });
  },
};
