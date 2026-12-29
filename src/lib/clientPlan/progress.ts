// "Progress" on the client's plan page: the weekly check-in, the roadmap and
// what a new weight means for the coach. The rules, with no screen or database
// in them. Nothing here ever changes a plan: see adjust.ts for that.
import { chargeOf, charges, isHigher } from './charge';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import type { ClientMeal } from './plan';

export const HUNGER = { hungry: 'Often hungry', right: 'Just right', full: 'Too full' } as const;
export const ENERGY = { low: 'Low', ok: 'OK', great: 'Great' } as const;
export type Hunger = keyof typeof HUNGER;
export type Energy = keyof typeof ENERGY;
export const isHunger = (v: unknown): v is Hunger => typeof v === 'string' && Object.hasOwn(HUNGER, v);
export const isEnergy = (v: unknown): v is Energy => typeof v === 'string' && Object.hasOwn(ENERGY, v);

export type CheckIn = { day: string; kg: number | null; hunger: Hunger | null; energy: Energy | null };
/** A saved check-in as the page uses it. */
export const toCheckIn = (r: { day: string; weight_kg: number | null; hunger: string | null; energy: string | null }): CheckIn => ({ day: r.day, kg: r.weight_kg === null ? null : Number(r.weight_kg), hunger: isHunger(r.hunger) ? r.hunger : null, energy: isEnergy(r.energy) ? r.energy : null });
/** The weight the plan's portions are worked out from. */
export const planKg = (state: PlanState) => state.adjusted?.at(-1)?.toKg ?? state.intake!.targets.weightKg;
/** Told us how the week felt, not only a weight. */
export const felt = (c: CheckIn) => c.hunger !== null || c.energy !== null;
export type Progress = {
  /** Oldest first. Only what they typed on this page: the weight from their form never comes here. */
  checkins: CheckIn[];
  goalKg: number | null;
  /** False when a weight goal isn't right for them; the page then never asks about weight */
  weight: boolean;
  /** Since they started, only ever going up */
  meals: number;
  charged: number;
  fullDays: number;
  /** The day the coach last updated their portions for a new weight */
  portions: string | null;
};

export const KG = { min: 30, max: 350 };
/** One decimal, comma or point; null when it isn't a weight. */
export function parseKg(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d{2,3}([.,]\d+)?\s*$/.test(v) ? Number(v.trim().replace(',', '.')) : NaN;
  const kg = Math.round(n * 10) / 10;
  return kg >= KG.min && kg <= KG.max ? kg : null;
}
/** So far from the last weight that it's more likely a slip of the finger. */
export const looksWrong = (kg: number, last: number) => Math.abs(kg - last) > last * 0.15;
/** Below a healthy weight for their height. */
export const tooLow = (kg: number, heightCm: number) => kg / (heightCm / 100) ** 2 < 18.5;

export type LoggedMeal = { day: string; eaten: boolean; other: ClientMeal['other'] };
export function countMeals(rows: LoggedMeal[], mealsADay: number) {
  const days = new Map<string, LoggedMeal[]>();
  for (const r of rows) days.set(r.day, [...(days.get(r.day) ?? []), r]);
  const tiers = [...days.values()].map((ms) => chargeOf([...ms, ...Array.from({ length: Math.max(0, mealsADay - ms.length) }, () => ({ eaten: false, other: null }))]));
  return { meals: rows.filter(charges).length, charged: tiers.filter((t) => isHigher(t, 'spark')).length, fullDays: tiers.filter((t) => t === 'vital').length };
}

/** The road, in order. Every stop counts something already done, so none is ever lost. */
export type Stop = { key: string; title: string; about: string; at: number; of: number; unit: string; done: boolean };
export function roadmap(p: Pick<Progress, 'checkins' | 'meals' | 'charged' | 'fullDays'>): Stop[] {
  const checkins = p.checkins.filter(felt).length;
  const stop = (key: string, title: string, about: string, have: number, of: number, unit: string): Stop => ({ key, title, about, at: Math.min(have, of), of, unit, done: have >= of });
  return [
    stop('meal', 'First meal', 'Tap “I’ve eaten it” after a meal.', p.meals, 1, 'meal'),
    stop('day', 'First full day', 'Log every meal in one day.', p.fullDays, 1, 'day'),
    stop('checkin', 'First check-in', 'Tell us how the week felt.', checkins, 1, 'check-in'),
    stop('week', '7 charged days', 'They don’t have to be in a row.', p.charged, 7, 'days'),
    stop('meals', '40 meals logged', 'Every one counts.', p.meals, 40, 'meals'),
    stop('month', '4 check-ins', 'Now we can see a real trend.', checkins, 4, 'check-ins'),
    stop('habit', '30 charged days', 'This is just how you eat now.', p.charged, 30, 'days'),
  ];
}

/** How far from the first weight to the goal, 0 to 1. Null without a goal or a weight. */
export function towardsGoal(checkins: CheckIn[], goalKg: number | null): number | null {
  const w = checkins.filter((c) => c.kg !== null);
  if (goalKg === null || !w.length) return null;
  const [from, now] = [w[0].kg!, w.at(-1)!.kg!];
  if (from === goalKg) return 1;
  return Math.min(1, Math.max(0, (from - now) / (from - goalKg)));
}

/** Their weight now for working out portions: the average of the last two check-ins, so one odd morning doesn't decide. Null until there are two. */
export function steadyKg(checkins: CheckIn[]): number | null {
  const w = checkins.flatMap((c) => (c.kg === null ? [] : [c.kg])).slice(-2);
  return w.length === 2 ? Math.round(((w[0] + w[1]) / 2) * 10) / 10 : null;
}
/** Smaller changes than this aren't worth new portions. */
export const MIN_CHANGE_KG = 2;
