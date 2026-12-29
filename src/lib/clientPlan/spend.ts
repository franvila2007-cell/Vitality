// What they paid for their food. Every number here was typed in by the client
// from their own receipt: nothing is estimated or filled in. Pure.
import { plusDays } from './week';

/** The row that holds the whole receipt of a week */
export const RECEIPT = 'receipt';
export const PAID_MAX = 200_000;
/** "Monday|ingredient id" to cents, for the last weeks */
export type Paid = Record<string, number>;

/** An amount like 3.50 or 3,5 in cents, or null when it isn't one. */
export function parseEuro(v: string): number | null {
  const s = v.replace(/€/g, '').trim();
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s.replace(',', '.')) * 100);
  return cents >= 1 && cents <= PAID_MAX ? cents : null;
}
export const paidFor = (paid: Paid, week: string, id: string): number | null => paid[`${week}|${id}`] ?? null;
/** What they paid for a food the last time before a week. */
export function lastPaid(paid: Paid, week: string, id: string): { week: string; cents: number } | null {
  const weeks = Object.keys(paid).filter((k) => k.endsWith(`|${id}`) && k.slice(0, 10) < week).map((k) => k.slice(0, 10)).sort();
  const at = weeks.at(-1);
  return at ? { week: at, cents: paid[`${at}|${id}`] } : null;
}
/** What a week came to: the receipt when they gave one, else the foods they priced. Null when nothing was typed. */
export function spentIn(paid: Paid, week: string): { cents: number; receipt: boolean; foods: number } | null {
  const receipt = paidFor(paid, week, RECEIPT);
  const foods = Object.entries(paid).filter(([k]) => k.startsWith(`${week}|`) && !k.endsWith(`|${RECEIPT}`));
  if (receipt === null && !foods.length) return null;
  return { cents: receipt ?? foods.reduce((n, [, c]) => n + c, 0), receipt: receipt !== null, foods: foods.length };
}
/** The weeks before, newest first, that have an amount. */
export const spentBefore = (paid: Paid, week: string, weeks = 6) => Array.from({ length: weeks }, (_, i) => plusDays(week, -7 * (i + 1))).flatMap((w) => { const s = spentIn(paid, w); return s ? [{ week: w, ...s }] : []; });
/** What the same foods came to the last time they bought them. */
export function lastTime(paid: Paid, week: string, ids: string[]): { cents: number; foods: number } {
  const known = ids.flatMap((id) => { const p = lastPaid(paid, week, id); return p ? [p.cents] : []; });
  return { cents: known.reduce((a, b) => a + b, 0), foods: known.length };
}
