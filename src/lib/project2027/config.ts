// Project 2027: 12-week group coaching programme. Shared by the public forms,
// their API routes and the coach pages.

export const P2027_START = '2027-01-11'; // Monday, week 1
export const P2027_WEEKS = 12;
export const P2027_END = '2027-04-04'; // Sunday, last day of week 12
// The EUR400 coaching credit rules, section 3 of the signed agreement.
export const CREDIT_CLAIM_DAYS = 14; // claim by 18 April
export const CREDIT_CALLS_NEEDED = 10; // of the 12 group calls
export const CREDIT_MIN_FOOD_DAYS = 5;

export const PHOTO_BUCKET = 'p2027-photos';
export const PHOTO_SLOTS = ['front', 'side', 'back'] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number];
/** weeks that ask for progress photos in the weekly check-in */
export const PHOTO_WEEKS = [4, 8, 12];

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DAY = 86_400_000;
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today's date in Malta (YYYY-MM-DD), whatever the server's timezone. */
export function maltaToday(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Europe/Malta' });
}

export function addDaysStr(d: string, n: number): string {
  return fmt(utc(d) + n * DAY);
}

/** Programme week for a date: 1–12 while it runs, 0 or less before it starts, 13+ after. */
export function rawWeekFor(date: string): number {
  return Math.floor((utc(date) - utc(P2027_START)) / (7 * DAY)) + 1;
}

/** Week number to pre-fill in the check-in form: always 1–12. */
export function checkinWeekFor(date = maltaToday()): number {
  return Math.min(P2027_WEEKS, Math.max(1, rawWeekFor(date)));
}

export const weekStart = (w: number) => addDaysStr(P2027_START, (w - 1) * 7);
export const weekEnd = (w: number) => addDaysStr(P2027_START, w * 7 - 1); // Sunday
/** the weekly group call is on Thursday */
export const callDay = (w: number) => addDaysStr(P2027_START, (w - 1) * 7 + 3);

export type Phase = 'before' | 'running' | 'after';
export function phaseFor(date: string): Phase {
  return date < P2027_START ? 'before' : date > P2027_END ? 'after' : 'running';
}

export const prettyDate = (d: string) =>
  new Date(utc(d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
