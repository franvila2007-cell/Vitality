// Training on the client's plan page: what a session is and what counts as a
// new best. Pure. It never turns into calories: food is not something to burn off.
import { isDay } from './week';

export const KINDS = { weights: 'Weights', cardio: 'Cardio', sport: 'Sport', class: 'Class', walk: 'Walk' } as const;
export type Kind = keyof typeof KINDS;
export const isKind = (v: unknown): v is Kind => typeof v === 'string' && Object.hasOwn(KINDS, v);
/** kg is null for bodyweight */
export type Lift = { name: string; kg: number | null; reps: number; sets: number };
export type Session = { day: string; kind: Kind; minutes: number | null; lifts: Lift[] };
export const MAX_LIFTS = 12;
export const COMMON_LIFTS = ['Squat', 'Bench press', 'Deadlift', 'Row', 'Shoulder press', 'Lat pulldown', 'Leg press', 'Hip thrust'];

const between = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
/** The exercises a client sent, or null when one can't be right. */
export function toLifts(v: unknown): Lift[] | null {
  if (!Array.isArray(v) || v.length > MAX_LIFTS) return null;
  const lifts: Lift[] = [];
  for (const x of v) {
    const name = typeof x?.name === 'string' ? x.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (!name || !Number.isInteger(x.reps) || !between(x.reps, 1, 100) || !Number.isInteger(x.sets) || !between(x.sets, 1, 20) || !(x.kg === null || between(x.kg, 0.5, 500))) return null;
    lifts.push({ name, reps: x.reps, sets: x.sets, kg: x.kg === null ? null : Math.round(x.kg * 100) / 100 });
  }
  return lifts;
}
export function toSession(r: { day: string; kind: string; minutes: number | null; lifts: unknown }): Session | null {
  return isDay(r.day) && isKind(r.kind) ? { day: r.day, kind: r.kind, minutes: r.minutes, lifts: toLifts(r.lifts) ?? [] } : null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The last time they did this exercise before a day. */
export const lastLift = (sessions: Session[], name: string, before: string): Lift | null =>
  [...sessions].sort((a, b) => b.day.localeCompare(a.day)).filter((s) => s.day < before).flatMap((s) => s.lifts).find((l) => same(l.name, name)) ?? null;
/** Heavier than ever before. The first time is a start, not a best. */
export function newBests(sessions: Session[], s: Session): Lift[] {
  const past = sessions.filter((x) => x.day < s.day).flatMap((x) => x.lifts);
  return s.lifts.filter((l) => { const kgs = past.filter((p) => same(p.name, l.name)).flatMap((p) => (p.kg === null ? [] : [p.kg])); return l.kg !== null && kgs.length > 0 && l.kg > Math.max(...kgs); });
}
/** Each exercise with its first and best weight, the ones done most first. */
export function liftProgress(sessions: Session[]): { name: string; first: number; best: number; times: number }[] {
  const by = new Map<string, { name: string; first: number; best: number; times: number }>();
  for (const s of [...sessions].sort((a, b) => a.day.localeCompare(b.day))) for (const l of s.lifts) {
    if (l.kg === null) continue;
    const at = by.get(l.name.toLowerCase());
    by.set(l.name.toLowerCase(), at ? { ...at, best: Math.max(at.best, l.kg), times: at.times + 1 } : { name: l.name, first: l.kg, best: l.kg, times: 1 });
  }
  return [...by.values()].sort((a, b) => b.times - a.times);
}
export const liftText = (l: Pick<Lift, 'kg' | 'reps' | 'sets'>) => `${l.kg === null ? 'Bodyweight' : `${l.kg} kg`}, ${l.sets} × ${l.reps}`;
