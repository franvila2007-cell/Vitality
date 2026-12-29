// Training on the client's plan page: what a session is and what counts as a
// new best. Pure. It never turns into calories: food is not something to burn off.
import { isTimed } from './exercises';
import { isDay, mondayOf, plusDays } from './week';

export const KINDS = { weights: 'Weights', cardio: 'Cardio', sport: 'Sport', class: 'Class', walk: 'Walk' } as const;
export type Kind = keyof typeof KINDS;
export const isKind = (v: unknown): v is Kind => typeof v === 'string' && Object.hasOwn(KINDS, v);
export const EFFORT = { easy: 'Easy', ok: 'Just right', hard: 'Hard' } as const;
export type Effort = keyof typeof EFFORT;
export const isEffort = (v: unknown): v is Effort => typeof v === 'string' && Object.hasOwn(EFFORT, v);
/** Kinds with a distance worth writing down */
export const hasKm = (k: Kind) => k === 'cardio' || k === 'walk';

/** One set as they did it. kg is null for bodyweight; reps are seconds for a timed exercise. */
export type SetDone = { kg: number | null; reps: number };
export type Lift = { name: string; sets: SetDone[] };
export type Details = { title: string | null; km: number | null; effort: Effort | null; note: string | null };
export type Session = Details & { day: string; kind: Kind; minutes: number | null; lifts: Lift[] };
/** Their own saved workout: just the exercises, in order */
export type Routine = { name: string; lifts: string[] };
export const NO_DETAILS: Details = { title: null, km: null, effort: null, note: null };

export const MAX_LIFTS = 20;
export const MAX_SETS = 20;
export const MAX_ROUTINES = 12;
export const NAME_MAX = 40;
export const NOTE_LEN = 300;
/** How far back a session can be added or changed */
export const TRAIN_BACK = 60;

const between = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const toSet = (x: { kg?: unknown; reps?: unknown } | null): SetDone | null =>
  x && Number.isInteger(x.reps) && between(x.reps, 1, 900) && (x.kg === null || between(x.kg, 0.5, 500)) ? { kg: x.kg === null ? null : Math.round(x.kg * 100) / 100, reps: x.reps } : null;

/** The exercises a client sent, or null when one can't be right. Also reads what was saved before every set was kept: one weight and reps, and how many sets. */
export function toLifts(v: unknown): Lift[] | null {
  if (!Array.isArray(v) || v.length > MAX_LIFTS) return null;
  const lifts: Lift[] = [];
  for (const x of v) {
    const name = words(x?.name, NAME_MAX);
    const raw = Array.isArray(x?.sets) ? x.sets : Number.isInteger(x?.sets) && between(x.sets, 1, MAX_SETS) ? Array.from({ length: x.sets }, () => ({ kg: x.kg, reps: x.reps })) : [];
    const sets = raw.map(toSet);
    if (!name || !sets.length || sets.length > MAX_SETS || sets.some((s: SetDone | null) => !s)) return null;
    lifts.push({ name, sets });
  }
  return lifts;
}
/** Everything about a session besides its sets, or null when something can't be right. */
export function toDetails(v: unknown): Details | null {
  const d = (v ?? {}) as Record<string, unknown>;
  const km = d.km ?? null;
  const effort = d.effort ?? null;
  if ((km !== null && !between(km, 0.1, 300)) || (effort !== null && !isEffort(effort))) return null;
  return { title: words(d.title, NAME_MAX) || null, km: km === null ? null : Math.round(km * 100) / 100, effort, note: words(d.note, NOTE_LEN) || null };
}
export function toSession(r: { day: string; kind: string; minutes: number | null; lifts: unknown; details?: unknown }): Session | null {
  return isDay(r.day) && isKind(r.kind) ? { day: r.day, kind: r.kind, minutes: r.minutes, lifts: toLifts(r.lifts) ?? [], ...(toDetails(r.details) ?? NO_DETAILS) } : null;
}
export function toRoutines(v: unknown): Routine[] | null {
  if (!Array.isArray(v) || v.length > MAX_ROUTINES) return null;
  const list = v.map((r) => ({ name: words(r?.name, NAME_MAX), lifts: Array.isArray(r?.lifts) ? [...new Set<string>(r.lifts.map((l: unknown) => words(l, NAME_MAX)))].filter(Boolean).slice(0, MAX_LIFTS) : [] }));
  return list.every((r) => r.name && r.lifts.length) && new Set(list.map((r) => r.name.toLowerCase())).size === list.length ? list : null;
}

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Heavier wins; at the same weight, more reps. */
const beats = (a: SetDone, b: SetDone) => (a.kg ?? 0) - (b.kg ?? 0) || a.reps - b.reps;
export const topSet = (sets: SetDone[]) => sets.reduce((best, s) => (beats(s, best) > 0 ? s : best));
/** The last time they did this exercise before a day. */
export const lastLift = (sessions: Session[], name: string, before: string): (Lift & { day: string }) | null =>
  sessions.filter((s) => s.day < before).sort((a, b) => b.day.localeCompare(a.day)).flatMap((s) => s.lifts.map((l) => ({ ...l, day: s.day }))).find((l) => same(l.name, name)) ?? null;

/** Better than ever before that day. The first time is a start, not a best. */
export function newBests(sessions: Session[], s: Pick<Session, 'day' | 'lifts'>): { name: string; set: SetDone }[] {
  const past = sessions.filter((x) => x.day < s.day).flatMap((x) => x.lifts);
  return s.lifts.flatMap((l) => {
    const before = past.filter((p) => same(p.name, l.name)).flatMap((p) => p.sets);
    const top = topSet(l.sets);
    return before.length && beats(top, topSet(before)) > 0 ? [{ name: l.name, set: top }] : [];
  });
}
export type LiftStory = { name: string; times: number; first: SetDone; best: SetDone; /** oldest first, the best set of each day */ days: { day: string; top: SetDone; sets: SetDone[] }[] };
/** Each exercise over time, the ones done most first. */
export function liftProgress(sessions: Session[]): LiftStory[] {
  const by = new Map<string, LiftStory>();
  for (const s of [...sessions].sort((a, b) => a.day.localeCompare(b.day))) for (const l of s.lifts) {
    const top = topSet(l.sets);
    const at = by.get(l.name.toLowerCase());
    const day = { day: s.day, top, sets: l.sets };
    by.set(l.name.toLowerCase(), at ? { ...at, times: at.times + 1, best: beats(top, at.best) > 0 ? top : at.best, days: [...at.days, day] } : { name: l.name, times: 1, first: top, best: top, days: [day] });
  }
  return [...by.values()].sort((a, b) => b.times - a.times);
}

const unit = (name: string) => (isTimed(name) ? ' sec' : '');
/** One set in words: "60 kg × 8", "12 reps", "45 sec". */
export const setText = (name: string, s: SetDone) => (s.kg === null ? (isTimed(name) ? `${s.reps} sec` : `${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}`) : `${s.kg} kg × ${s.reps}${unit(name)}`);
/** All sets in words, short when they were all alike. */
export function liftText(l: Lift): string {
  const alike = l.sets.every((s) => s.kg === l.sets[0].kg && s.reps === l.sets[0].reps);
  if (alike) return `${l.sets.length} × ${setText(l.name, l.sets[0])}`;
  return l.sets.map((s) => (s.kg === null ? `${s.reps}${unit(l.name)}` : `${s.kg} kg × ${s.reps}${unit(l.name)}`)).join(', ');
}
export const setCount = (lifts: Lift[]) => lifts.reduce((n, l) => n + l.sets.length, 0);
/** Every kilo moved, or 0 when it was all bodyweight or held for time. */
export const kgMoved = (lifts: Lift[]) => Math.round(lifts.filter((l) => !isTimed(l.name)).flatMap((l) => l.sets).reduce((n, s) => n + (s.kg ?? 0) * s.reps, 0));
/** What a session is called in a list. */
export const sessionName = (s: Pick<Session, 'title' | 'kind'>) => s.title ?? KINDS[s.kind];
export const inWeek = (sessions: Session[], monday: string) => sessions.filter((s) => s.day >= monday && s.day < plusDays(monday, 7));
/** Sessions a week for the last weeks, oldest first, this week last. */
export const weekCounts = (sessions: Session[], today: string, weeks = 8) => Array.from({ length: weeks }, (_, i) => { const monday = plusDays(mondayOf(today), (i - weeks + 1) * 7); return { monday, n: inWeek(sessions, monday).length }; });
