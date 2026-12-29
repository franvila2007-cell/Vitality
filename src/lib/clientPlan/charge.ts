// The day's charge and "I had something else": the rules, with no screen or
// database in them. This is the plan page's own tier. It is worked out from
// logged meals only and is not connected to the app's daily score
// (src/lib/ranking.ts); only the names and artwork are shared.
import type { Tier } from '@/lib/ranking';
import type { ClientDay, ClientMeal } from './plan';

export const OTHER_SIZES = ['same', 'bigger', 'much_bigger', 'skipped'] as const;
/** How a meal that wasn't the planned one was logged: by size, or 'tracked' when they told us what it was. */
export type OtherSize = (typeof OTHER_SIZES)[number] | 'tracked';
export type Sized = (typeof OTHER_SIZES)[number];
export const OTHER_LABEL: Record<OtherSize, string> = { same: 'About the same', bigger: 'Bigger', much_bigger: 'A lot bigger', skipped: 'Skipped it', tracked: 'Tracked' };
export const NOTE_MAX = 140;
const TIMES: Record<Sized, number> = { same: 1, bigger: 1.5, much_bigger: 2, skipped: 0 };

export const isSized = (x: unknown): x is Sized => (OTHER_SIZES as readonly unknown[]).includes(x);
export const isOtherSize = (x: unknown): x is OtherSize => x === 'tracked' || isSized(x);
/** A rough guess from the planned meal's calories, to the nearest 50. Never protein, carbs or fat. */
export const roughKcal = (planned: number, size: Sized) => Math.round((planned * TIMES[size]) / 50) * 50;

/** Never Flat: a day with nothing logged simply has no tier yet. */
export type ChargeTier = Exclude<Tier, 'flat'>;
type Logged = Pick<ClientMeal, 'eaten' | 'other'>;

/** They've told us about this meal, whatever they had. */
export const answered = (m: Logged) => m.eaten || !!m.other;
/** Charges the ring: anything but a skipped meal. */
export const charges = (m: Logged) => m.eaten || (!!m.other && m.other.size !== 'skipped');

/** Eating out picked in the plan and ticked as eaten counts as a planned meal. */
export function chargeOf(meals: Logged[]): ChargeTier | null {
  const logged = meals.filter(charges).length;
  if (!logged) return null;
  if (logged === meals.length) return meals.filter((m) => m.eaten).length >= meals.length - 1 ? 'vital' : 'charged';
  return logged > 1 ? 'charged' : 'spark';
}

const ORDER: (ChargeTier | null)[] = [null, 'spark', 'charged', 'vital'];
export const isHigher = (a: ChargeTier | null, b: ChargeTier | null) => ORDER.indexOf(a) > ORDER.indexOf(b);
export const chargedDays = (days: Pick<ClientDay, 'meals'>[]) => days.filter((d) => isHigher(chargeOf(d.meals), 'spark')).length;

/** The next meal still to come after this one, today or later, whatever day this one was. */
export function nextMeal(days: Pick<ClientDay, 'date' | 'meals'>[], today: string, date: string, slot: ClientMeal['slot']): { date: string; slot: ClientMeal['slot'] } | null {
  for (const d of days) {
    if (d.date < today || d.date < date) continue;
    const from = d.date === date ? d.meals.findIndex((m) => m.slot === slot) + 1 : 0;
    const next = d.meals.slice(from).find((m) => !answered(m));
    if (next) return { date: d.date, slot: next.slot };
  }
  return null;
}
