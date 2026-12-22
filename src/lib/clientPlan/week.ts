// The client's week: which approved recipe goes on which day. Fixed and
// deterministic (no AI): the same plan always gives the same week. Pure, used
// by the server and the browser.

const DAY_MS = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Calendar date in Malta, YYYY-MM-DD, whatever the device's or server's timezone. */
export const maltaToday = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Europe/Malta' });
export const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(toMs(d)) && new Date(toMs(d)).toISOString().startsWith(d);
export const plusDays = (d: string, n: number) => new Date(toMs(d) + n * DAY_MS).toISOString().slice(0, 10);
/** 0 = Monday … 6 = Sunday */
export const weekday = (d: string) => (new Date(toMs(d)).getUTCDay() + 6) % 7;
export const mondayOf = (d: string) => plusDays(d, -weekday(d));
export const weekOf = (d: string) => Array.from({ length: 7 }, (_, i) => plusDays(mondayOf(d), i));
export const dayName = (d: string) => new Date(toMs(d)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
export const shortDate = (d: string) => new Date(toMs(d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export type WeekOption = { key: string; mainProteinId: string };

/** Positions 0..n-1 over seven days, never the same option two days running (Sunday to Monday included). */
function rotation(n: number): number[] {
  const seq = Array.from({ length: 7 }, (_, d) => d % n);
  if (n > 2 && seq[6] === seq[0]) seq[6] = 1;
  return seq;
}

function permutations(items: number[]): number[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/**
 * Spreads each meal's options over Monday to Sunday. The first meal follows
 * the plan's order; each later meal uses the order that puts the same main
 * protein twice in one day the fewest times (first such order wins).
 * Returns, per meal, seven recipe keys starting on Monday.
 */
export function fillWeek(meals: WeekOption[][]): string[][] {
  const placed: WeekOption[][] = [];
  for (const options of meals) {
    if (!options.length) { placed.push([]); continue; }
    const seq = rotation(options.length);
    let best: WeekOption[] = [];
    let bestClashes = Infinity;
    for (const order of permutations(options.map((_, i) => i))) {
      const week = seq.map((i) => options[order[i]]);
      const clashes = week.reduce((s, o, d) => s + placed.filter((p) => p[d]?.mainProteinId && p[d].mainProteinId === o.mainProteinId).length, 0);
      if (clashes < bestClashes) { best = week; bestClashes = clashes; }
      if (!placed.length || clashes === 0) break;
    }
    placed.push(best);
  }
  return placed.map((week) => week.map((o) => o.key));
}
