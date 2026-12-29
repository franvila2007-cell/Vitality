// What a client really ate: the shape of a logged meal and how a day adds up.
// Pure, shared by the server and the browser. Calories of anything that isn't
// from the plan are always called a rough guess. Protein, carbs and fat are
// only counted for foods on our food list, never guessed: null means unknown.
import { EATING_OUT, type ClientDay, type ClientMeal, type ClientPlan, type PlanMacros } from './plan';

export type HadItem = { label: string; kcal: number; protein: number | null; carbs: number | null; fat: number | null };
/** One logged meal, or a day's snacks and drinks */
export type Had = Omit<HadItem, 'label'> & { name: string; items?: HadItem[] };
/** A day's snacks and drinks are saved like a meal */
export const EXTRA = 'extra';
export const MAX_ITEMS = 20;
export const LABEL_MAX = 80;
export const READ_MAX = 200;

const whole = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);
/** The foods a client sent, or null when something about them can't be right. */
export function toItems(v: unknown): HadItem[] | null {
  if (!Array.isArray(v) || v.length > MAX_ITEMS) return null;
  const items: HadItem[] = [];
  for (const x of v) {
    const label = typeof x?.label === 'string' ? x.label.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX) : '';
    const kcal = whole(x?.kcal, 5000);
    if (!label || kcal === null) return null;
    items.push({ label, kcal, protein: whole(x.protein, 500), carbs: whole(x.carbs, 1000), fat: whole(x.fat, 500) });
  }
  return items;
}
/** Foods added up. A macro counts what we know, and is null when we know none of it. */
export function hadOf(items: HadItem[]): Had {
  const sum = (k: 'protein' | 'carbs' | 'fat') => { const known = items.flatMap((i) => (i[k] === null ? [] : [i[k]])); return known.length ? known.reduce((a, b) => a + b, 0) : null; };
  return { name: items.map((i) => i.label).join(', '), kcal: items.reduce((a, i) => a + i.kcal, 0), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat'), items };
}
/** Reads what was saved, whatever is in there. */
export function toHad(v: unknown): Had | null {
  const h = v as Partial<Had> | null;
  if (!h || typeof h.name !== 'string' || typeof h.kcal !== 'number') return null;
  const n = (x: unknown) => (typeof x === 'number' ? x : null);
  return { name: h.name, kcal: h.kcal, protein: n(h.protein), carbs: n(h.carbs), fat: n(h.fat), ...(Array.isArray(h.items) ? { items: h.items } : {}) };
}

type Known = Pick<ClientPlan, 'recipes' | 'slots' | 'out'>;
export const orderOf = (plan: Pick<ClientPlan, 'out'>, key: string | null) => (key ? (plan.out.flatMap((p) => p.orders).find((o) => o.key === key) ?? null) : null);
/** Where to eat for this meal, each place with the order nearest to what's set aside first. */
export const placesFor = (plan: Known, slot: ClientMeal['slot']) => {
  const aside = plan.slots.find((s) => s.slot === slot)!.kcal;
  return plan.out.map((p) => ({ ...p, orders: p.orders.filter((o) => slot !== 'breakfast' || o.breakfast).sort((a, b) => Math.abs(a.kcal - aside) - Math.abs(b.kcal - aside)) })).filter((p) => p.orders.length);
};
/** A meal as planned, ready to be logged. */
export function plannedMeal(plan: Known, m: Pick<ClientMeal, 'slot' | 'choice' | 'order'>): Had {
  const r = m.choice === EATING_OUT ? orderOf(plan, m.order) : plan.recipes.find((x) => x.key === m.choice);
  if (r) return { name: r.name, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat };
  return { name: 'Eating out', kcal: plan.slots.find((s) => s.slot === m.slot)!.kcal, protein: null, carbs: null, fat: null };
}
/** What a meal came to, or null when it isn't logged. A skipped meal is logged and comes to nothing. */
export function loggedMeal(plan: Known, m: ClientMeal): Had | null {
  if (m.eaten) return m.had ?? plannedMeal(plan, m);
  if (!m.other) return null;
  if (m.other.size === 'tracked' && m.had) return m.had;
  return { name: m.other.size === 'skipped' ? 'Skipped' : m.other.note || 'Something else', kcal: m.other.kcal, protein: null, carbs: null, fat: null };
}
export type DaySoFar = PlanMacros & { /** something in it is a rough guess */ rough: boolean; /** some food in it has no protein number */ gaps: boolean; meals: { slot: string; had: Had }[] };
/** Everything logged on a day, snacks and drinks included. */
export function daySoFar(plan: Known, day: ClientDay): DaySoFar {
  const meals: DaySoFar['meals'] = day.meals.flatMap((m) => { const had = loggedMeal(plan, m); return had ? [{ slot: m.slot, had }] : []; });
  if (day.extra) meals.push({ slot: EXTRA, had: day.extra });
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const { had } of meals) { t.kcal += had.kcal; t.protein += had.protein ?? 0; t.carbs += had.carbs ?? 0; t.fat += had.fat ?? 0; }
  return {
    ...t, meals,
    rough: !!day.extra || day.meals.some((m) => (m.other && m.other.size !== 'skipped') || (m.eaten && m.choice === EATING_OUT)),
    gaps: meals.some(({ had }) => had.kcal > 0 && (had.protein === null || had.items?.some((i) => i.protein === null && i.kcal > 0))),
  };
}

/** A past day, as Progress shows it. */
export type PastDay = { day: string; meals: { slot: string; name: string; kcal: number; protein: number | null }[] };
/** The last weeks, oldest first: older days as saved, this week's as it is on the screen now. */
export function pastDays(plan: ClientPlan): PastDay[] {
  const now = plan.days.filter((d) => d.date <= plan.today).map((d) => ({ day: d.date, meals: daySoFar(plan, d).meals.map(({ slot, had }) => ({ slot, name: had.name, kcal: had.kcal, protein: had.protein })) }));
  return [...plan.history.filter((h) => h.day < plan.days[0].date), ...now];
}
/** Foods they've tracked before, newest first, to add again with one tap. */
export function usuals(plan: ClientPlan, max = 6): HadItem[] {
  const all = [...plan.days].reverse().flatMap((d) => [d.extra, ...d.meals.map((m) => m.had)]).flatMap((h) => h?.items ?? []);
  const seen = new Set<string>();
  return [...all, ...plan.usuals].filter((i) => { const k = i.label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
}
