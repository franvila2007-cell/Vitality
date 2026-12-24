// The week's shopping list and what it costs. Prices are only ever ones a shop
// gave us, with the day they were checked: a food without one is left out of
// the total and said so, never guessed. Pure, used by the server and the browser.
import type { IngredientCategory } from '@/lib/mealPlan/ingredientTypes';
import type { ClientPlan, ClientRecipe } from './plan';
import { mondayOf, plusDays } from './week';

export type ShopPrice = { id: string; name: string; packG: number; cents: number; byWeight: boolean; checked: string };
export type ClientShop = { id: string; name: string; prices: ShopPrice[] };
/** Older prices than this no longer count. */
export const PRICE_DAYS = 60;

export type ShoppingItem = { id: string; food: string; name: string; group: IngredientCategory; /** null: only pinches of it */ grams: number | null };

/** Everything needed for the meals still to come in a week (from today on), added up. */
export function shoppingList(plan: Pick<ClientPlan, 'days' | 'recipes' | 'today'>, week: string): ShoppingItem[] {
  const items = new Map<string, ShoppingItem>();
  for (const d of plan.days) {
    if (d.date < plan.today || mondayOf(d.date) !== week) continue;
    for (const m of d.meals) {
      if (m.eaten || m.other) continue;
      for (const i of plan.recipes.find((r) => r.key === m.choice)?.ingredients ?? []) {
        const now = items.get(i.id);
        items.set(i.id, { id: i.id, food: i.food, name: i.name, group: i.group, grams: i.grams === null ? now?.grams ?? null : (now?.grams ?? 0) + i.grams });
      }
    }
  }
  return [...items.values()];
}

/** The week the list opens on: this one, or next week once only Sunday is left. */
export const shoppingWeek = (today: string) => (plusDays(mondayOf(today), 6) === today ? plusDays(today, 1) : mondayOf(today));

/** What they pay at the till: whole packs, or the grams they take when it's sold loose. */
const till = (p: ShopPrice, grams: number) => (p.byWeight ? (p.cents * grams) / p.packG : p.cents * Math.ceil(grams / p.packG));

export type Basket = { shop: ClientShop; /** cents, for the foods with a price */ cents: number; priced: string[]; missing: string[]; /** oldest check among the prices used */ checked: string | null };

export function basket(shop: ClientShop, items: ShoppingItem[]): Basket {
  const weighed = items.filter((i) => i.grams !== null);
  const used = weighed.flatMap((i) => { const p = shop.prices.find((x) => x.id === i.id); return p ? [{ i, p }] : []; });
  return {
    shop, cents: Math.round(used.reduce((s, { i, p }) => s + till(p, i.grams!), 0)),
    priced: used.map(({ i }) => i.id), missing: weighed.filter((i) => !used.some((u) => u.i.id === i.id)).map((i) => i.id),
    checked: used.map(({ p }) => p.checked).sort()[0] ?? null,
  };
}

/** Shops side by side, cheapest first, on the foods all of them have a price for: anything else isn't a fair comparison. */
export function compareShops(shops: ClientShop[], items: ShoppingItem[]): { same: number; rows: { shop: ClientShop; cents: number }[] } | null {
  if (shops.length < 2) return null;
  const same = items.filter((i) => i.grams !== null && shops.every((s) => s.prices.some((p) => p.id === i.id)));
  if (same.length < 3) return null;
  return { same: same.length, rows: shops.map((shop) => ({ shop, cents: basket(shop, same).cents })).sort((a, b) => a.cents - b.cents) };
}

/** What one plate uses, in cents, or null when any weighed food in it has no price. */
export function plateCost(shop: ClientShop, r: Pick<ClientRecipe, 'ingredients'>): number | null {
  let cents = 0;
  for (const i of r.ingredients) {
    if (i.grams === null) continue;
    const p = shop.prices.find((x) => x.id === i.id);
    if (!p) return null;
    cents += (p.cents * i.grams) / p.packG;
  }
  return Math.round(cents);
}

export const euro = (cents: number) => `€${(cents / 100).toFixed(2)}`;

const EGG_G = 50;
/** An amount the way you'd shop for it. */
export const shopAmount = (i: Pick<ShoppingItem, 'id' | 'grams'>) =>
  i.grams === null ? 'a little' : i.id === 'eggs' ? `${Math.ceil(i.grams / EGG_G)} eggs` : i.grams >= 1000 ? `${Number((i.grams / 1000).toFixed(2))} kg` : `${Math.round(i.grams)} g`;
