import { useCallback, useEffect, useRef } from "react";
import { recordPractice } from "../auth";

// Count visible song time, including reading the score or playing without audio.
export function usePracticeTime(userId?: number) {
  const flush = useRef<(finish?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    if (!userId) return;
    let start: number | null = null;
    let pending = Promise.resolve();
    const sync = (visible: boolean) => {
      const now = Date.now();
      const from = start;
      start = visible ? now : null;
      // Ignore a long suspension, e.g. the computer went to sleep.
      if (from === null || now <= from || now - from > 60_000) return pending;
      const save = recordPractice(userId, from, now);
      pending = Promise.all([pending.catch(() => {}), save]).then(() => {});
      return pending;
    };
    const tick = () => sync(!document.hidden).catch(() => {});
    const hide = () => sync(false).catch(() => {});
    flush.current = (finish) => sync(!finish && !document.hidden);
    tick();
    const timer = window.setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", tick);
      hide();
      flush.current = async () => {};
    };
  }, [userId]);
  return useCallback((finish?: boolean) => flush.current(finish), []);
}
