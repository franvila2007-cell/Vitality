// The client's food budget, and swaps that suit it. A budget never touches
// their calories or macros: it only points at other dishes in their own plan.
// Pure, used by the server and the browser.
import type { Band } from './foodCosts';
import type { ClientPlan, ClientRecipe } from './plan';
import { plateCost, type ClientShop } from './shopping';
import { mondayOf } from './week';

export const LEVELS = { low: 'Low', medium: 'Medium', high: 'High', any: 'Any budget' } as const;
export type Level = keyof typeof LEVELS;
export const isLevel = (v: unknown): v is Level => typeof v === 'string' && Object.hasOwn(LEVELS, v);

/** Euro a week for one person: the least and most we plan for, and where low and medium end. */
export const EURO = { min: 40, max: 250, low: 60, medium: 100 };
export const levelOfEuro = (euro: number): Level => (euro <= EURO.low ? 'low' : euro <= EURO.medium ? 'medium' : 'high');

/** The form asked this in its own words. */
const FORM: Record<string, Level> = { 'Budget-friendly': 'low', Moderate: 'medium', 'Not a concern': 'any' };
export const levelFromForm = (brief: string[]): Level | null => FORM[brief.find((l) => l.startsWith('Food budget: '))?.slice(13) ?? ''] ?? null;

const POINTS: Record<Band, number> = { low: 0, medium: 1, high: 2 };
/** Too little of a food to change what a dish costs. */
const LITTLE = { protein: 30, dairy: 40, carb: 40, veg: 50, fruit: 50, fat: 20, flavour: 25 } as const;

/** How much a dish usually costs next to the others. What it's built on counts double. */
export function dishBand(r: Pick<ClientRecipe, 'ingredients'>): { band: Band; points: number } {
  const points = r.ingredients.reduce((s, i) => (i.grams === null || i.grams < LITTLE[i.group] ? s : s + POINTS[i.cost] * (i.group === 'protein' ? 2 : 1)), 0);
  return { band: points >= 4 ? 'high' : points >= 2 ? 'medium' : 'low', points };
}

export type Swap = { day: string; slot: ClientRecipe['slot']; from: ClientRecipe; to: ClientRecipe; /** cents a plate, only when the shop has a price for everything in both */ saves: number | null };
/** A dish shouldn't come round more often than this in a week because of its price. */
const MOST_A_WEEK = 3;

/**
 * Meals still to come in a week that usually cost more than the budget suits,
 * each with a cheaper dish for the same meal from the client's own recipes.
 * Only ever a suggestion.
 */
export function budgetSwaps(plan: Pick<ClientPlan, 'days' | 'recipes' | 'today'>, week: string, level: Level | null, shop: ClientShop | null): Swap[] {
  if (level !== 'low' && level !== 'medium') return [];
  const days = plan.days.filter((d) => mondayOf(d.date) === week);
  const chosen = new Map(days.flatMap((d) => d.meals.map((m) => [`${d.date}|${m.slot}`, m.choice])));
  const swaps: Swap[] = [];
  for (const [n, d] of days.entries()) {
    if (d.date < plan.today) continue;
    for (const m of d.meals) {
      const from = plan.recipes.find((r) => r.key === m.choice);
      if (m.eaten || m.other || !from) continue;
      const now = dishBand(from);
      if (now.band === 'low' || (level === 'medium' && now.band !== 'high')) continue;
      const beside = [days[n - 1], days[n + 1]].map((x) => x && chosen.get(`${x.date}|${m.slot}`));
      const times = (key: string) => days.filter((x) => chosen.get(`${x.date}|${m.slot}`) === key).length;
      const paid = shop ? plateCost(shop, from) : null;
      const [best] = plan.recipes.filter((r) => r.slot === m.slot && r.key !== from.key && !beside.includes(r.key) && times(r.key) < MOST_A_WEEK)
        .map((r) => { const c = shop ? plateCost(shop, r) : null; return { r, points: dishBand(r).points, saves: paid === null || c === null ? null : paid - c }; })
        // Real prices win over "usually".
        .filter((x) => dishBand(x.r).band !== now.band && x.points < now.points && (x.saves === null || x.saves > 0))
        .sort((a, b) => a.points - b.points || times(a.r.key) - times(b.r.key));
      if (!best) continue;
      chosen.set(`${d.date}|${m.slot}`, best.r.key);
      swaps.push({ day: d.date, slot: m.slot, from, to: best.r, saves: best.saves });
    }
  }
  return swaps;
}
