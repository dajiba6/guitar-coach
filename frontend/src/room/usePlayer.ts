import { useEffect, useCallback, useRef, useState, useMemo } from "react";
import { audio } from "../audio";
import { strings } from "../music";
import type { Song } from "./score";

type Range = [number, number];
export function usePlayer(
  song: Song,
  range: Range | null,
  practice: boolean,
  initial: { bpm: number; beats: number; accent: boolean },
) {
  const [bpm, setBpm] = useState(initial.bpm);
  const [mode, setMode] = useState<"song" | "click" | "idle">("idle");
  const [loop, setLoop] = useState(false);
  const [meter, setMeter] = useState(initial.beats);
  const [mix, setMix] = useState({
    guitar: 0.8,
    click: 0.46,
    vocal: 0.75,
    accent: initial.accent,
    count: false,
    offset: 0,
  });
  const [voice, setVoice] = useState<HTMLAudioElement>();
  const [error, setError] = useState("");
  const [beat, setBeat] = useState(0);
  const [soloPulse, setSoloPulse] = useState(0);
  const [pre, setPre] = useState(0);
  const [revision, bump] = useState(0);
  const position = useRef(0);
  const [first, last] = range ?? [0, song.bars.length - 1];
  const from = first * song.beats,
    end = (last + 1) * song.beats;
  const steps = useMemo(() => song.bars.flat(), [song]);
  const index = Math.max(
    0,
    steps.findLastIndex((s) => s.at <= beat + 0.00001),
  );
  const active = steps[index];
  const running = mode === "song";
  const repeat = loop || practice || !!range;
  const current = useRef(mix);
  current.current = mix;
  const countIn = useRef(false);
  const seek = useCallback(
    (at: number) => {
      position.current = Math.min(
        song.bars.length * song.beats,
        Math.max(0, at),
      );
      setBeat(position.current);
      countIn.current = false;
      setPre(0);
      bump((i) => i + 1);
    },
    [song],
  );
  const stop = useCallback(() => {
    setMode("idle");
    setPre(0);
    countIn.current = false;
  }, []);
  function play() {
    if (running) {
      stop();
      return;
    }
    void audio.unlock();
    if (position.current >= end || position.current < from) seek(from);
    countIn.current = mix.count;
    setMode("song");
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  useEffect(() => {
    stop();
    seek(0);
  }, [song]);
  useEffect(
    () => () => {
      if (voice) {
        voice.pause();
        URL.revokeObjectURL(voice.src);
      }
    },
    [voice],
  );
  function attach(file?: File) {
    setError("");
    if (!file) {
      setVoice(undefined);
      return;
    }
    const v = new Audio(URL.createObjectURL(file));
    v.onerror = () => {
      setError("人声文件无法播放，请换用浏览器支持的音频。");
      setVoice((prev) => (prev === v ? undefined : prev));
    };
    setVoice(v);
  }
  useEffect(() => {
    if (mode === "idle") return;
    let disposed = false,
      timer = 0,
      cleanup = () => {};
    audio
      .unlock()
      .then((ctx) => {
        if (disposed) return;
        const guitar = audio.channel(),
          click = audio.channel();
        const solo = mode === "click";
        const initial = solo ? 0 : position.current;
        const count = !solo && countIn.current ? 4 : 0;
        const seconds = 60 / bpm;
        // Anchor the beat grid to the audio clock. Schedule a short window ahead of the visible playhead.
        const zero = ctx.currentTime + 0.035 + count * seconds;
        const length = end - from;
        let pulse = count ? -count : Math.ceil(initial - 0.00001);
        let note = steps.findIndex((s) => s.at >= initial - 0.00001);
        if (note < 0) note = steps.length;
        const wrap = (raw: number) =>
          raw < end ? raw : from + ((raw - end) % length);
        let cycles = 0,
          voiceBusy = false;
        const tick = () => {
          const mix = current.current;
          guitar.gain.value = mix.guitar;
          click.gain.value = mix.click;
          const elapsed = (ctx.currentTime - zero) / seconds;
          const raw = initial + Math.max(0, elapsed);
          const limit = initial + (ctx.currentTime + 0.085 - zero) / seconds;
          if (!solo && !repeat && raw >= end) {
            position.current = end;
            setBeat(end);
            stop();
            return;
          }
          if (count && elapsed < 0) setPre(Math.min(4, Math.ceil(-elapsed)));
          else {
            setPre(0);
            countIn.current = false;
          }
          while (
            pulse < 0
              ? pulse < limit - initial
              : pulse <= limit && (solo || repeat || pulse < end)
          ) {
            const before = pulse < 0;
            audio.click(
              mix.accent &&
                (before
                  ? pulse === -4
                  : pulse % (solo ? meter : song.beats) === 0),
              zero + (before ? pulse : pulse - initial) * seconds,
              click,
            );
            pulse++;
            if (before && !pulse) pulse = Math.ceil(initial - 0.00001);
          }
          if (solo) {
            setSoloPulse(Math.floor(raw) % meter);
            return;
          }
          const now = wrap(raw);
          position.current = now;
          setBeat(now);
          while (true) {
            if (note === steps.length || steps[note].at >= end) {
              if (!repeat) break;
              cycles++;
              note = steps.findIndex((s) => s.at >= from);
            }
            const step = steps[note],
              when = step.at + cycles * length;
            if (when > limit) break;
            const order = step.stroke === "↑" ? -1 : 1;
            const notes = [...step.notes].sort((a, b) => (a.s - b.s) * order);
            notes.forEach(({ s, fret }, i) =>
              audio.pluck(
                strings[s] + fret,
                zero +
                  (when - initial) * seconds +
                  (step.stroke ? i * 0.016 : 0),
                notes.length > 1 ? 0.4 : 0.75,
                guitar,
              ),
            );
            note++;
          }
          if (voice && !practice) {
            const target = (now * 60) / song.bpm - mix.offset;
            voice.volume = mix.vocal;
            if (
              elapsed < 0 ||
              target < 0 ||
              target >= voice.duration ||
              !mix.vocal
            ) {
              if (!voice.paused) voice.pause();
            } else if (voice.readyState >= 1 && !voiceBusy) {
              if (voice.playbackRate !== bpm / song.bpm)
                voice.playbackRate = bpm / song.bpm;
              if (Math.abs(voice.currentTime - target) > 0.1)
                voice.currentTime = target;
              if (voice.paused) {
                voiceBusy = true;
                void voice
                  .play()
                  .then(() => {
                    voiceBusy = false;
                  })
                  .catch(() => {
                    if (!disposed) setError("人声未能播放，请暂停后再开始。");
                  });
              }
            }
          }
        };
        cleanup = () => {
          guitar.disconnect();
          click.disconnect();
          voice?.pause();
        };
        tick();
        timer = window.setInterval(tick, 25);
      })
      .catch(() => {
        if (!disposed) {
          stop();
          setError("无法启动音频，请再试一次。");
        }
      });
    return () => {
      disposed = true;
      clearInterval(timer);
      cleanup();
    };
  }, [
    mode,
    bpm,
    song,
    steps,
    from,
    end,
    meter,
    revision,
    voice,
    practice,
    repeat,
  ]);
  return {
    beat,
    active,
    steps,
    index,
    repeat,
    pre,
    mode,
    running,
    bpm,
    setBpm,
    loop,
    setLoop,
    meter,
    setMeter,
    mix,
    setMix,
    voice,
    attach,
    play,
    stop,
    seek,
    error,
    setError,
    pulse: mode === "click" ? soloPulse : Math.floor(beat) % song.beats,
    toggleClick: () => {
      if (mode === "click") {
        stop();
        setBeat(position.current);
      } else {
        void audio.unlock();
        countIn.current = false;
        setMode("click");
      }
    },
  };
}
export type Player = ReturnType<typeof usePlayer>;
