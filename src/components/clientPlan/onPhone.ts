import { useCallback, useEffect, useSyncExternalStore } from 'react';

// Small things that live on this phone only: a workout that isn't finished yet,
// how many people they cook for, how long they rest.
const CHANGED = 'plan-on-phone';
const listen = (f: () => void) => { window.addEventListener(CHANGED, f); window.addEventListener('storage', f); return () => { window.removeEventListener(CHANGED, f); window.removeEventListener('storage', f); }; };
// Private browsing can refuse storage: then it lasts until the page closes.
const spare = new Map<string, string>();
const get = (key: string) => { try { return localStorage.getItem(key) ?? spare.get(key) ?? null; } catch { return spare.get(key) ?? null; } };

export function keep(key: string, value: string | null) {
  if (value === null) spare.delete(key); else spare.set(key, value);
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* see above */ }
  window.dispatchEvent(new Event(CHANGED));
}
export function useKept(key: string): [string | null, (v: string | null) => void] {
  return [useSyncExternalStore(listen, () => get(key), () => null), useCallback((v) => keep(key, v), [key])];
}
export const readKept = get;

/** The unfinished workout of whoever's plan this is. */
export const workoutKey = () => (typeof window === 'undefined' ? '' : `plan-workout|${window.location.pathname}`);

export const PEOPLE = [1, 2, 3, 4, 5, 6];
/** How many people they cook for. One portion is always theirs, as planned. */
export function usePeople(): [number, (n: number) => void] {
  const [v, set] = useKept('plan-people');
  const n = Number(v);
  return [PEOPLE.includes(n) ? n : 1, (x) => set(String(x))];
}

/** Keeps the screen on, where the phone allows it. */
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const stay = async () => {
      if (document.visibilityState !== 'visible') return;
      const l = await navigator.wakeLock?.request('screen').catch(() => null);
      if (over) l?.release(); else lock = l ?? null;
    };
    stay();
    document.addEventListener('visibilitychange', stay);
    return () => { over = true; document.removeEventListener('visibilitychange', stay); lock?.release(); };
  }, []);
}

/** What's been prepared today, and where they are in it. */
export const prepKey = (today: string) => `plan-prep-${today}`;
export const ticks = (kept: string | null): string[] => { try { const v = JSON.parse(kept ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
