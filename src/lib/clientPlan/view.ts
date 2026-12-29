// What the private plan page is allowed to know. Built field by field, so
// nothing else in the saved plan (surname, email, weight, height, medical
// answers, allergies, coach flags) can reach the browser. Pure.
import { createHash } from 'node:crypto';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import type { Recipe } from '@/lib/mealPlan/recipes';
import { kitchenIngredients } from '@/lib/mealPlan/intake';
import { cookingFromForm, isCookTime, isCooking, timeFromForm } from '@/lib/mealPlan/cooking';
import { toBuy } from '@/lib/mealPlan/kitchen';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';
import { stepsOf } from '@/lib/mealPlan/steps';
import { islandOf } from '@/lib/shops/towns';
import { isLevel, levelFromForm } from './budget';
import { isOtherSize } from './charge';
import { eatingOut } from './eatingOut';
import { allBands, type Bands } from './foodCosts';
import { foodKey, foodsFrom, plain } from './foods';
import { EXTRA, toHad } from './log';
import { EATING_OUT, TRAINING_TIMES, type ClientMeal, type ClientPlan, type ClientRecipe, type Rating, type TrainingTime } from './plan';
import { fillWeek, maltaToday, plusDays, weekday, weekOf } from './week';

export type SavedMeal = { day: string; slot: string; choice: string | null; choice_plan_id: string | null; eaten: boolean; other: string | null; other_note: string | null; other_kcal: number | null; had?: unknown; out_order?: string | null; water?: number | null };

/** One press of "Make my recipes" */
export type KitchenRun = { id: string; slot: string; status: string; recipes: unknown; photos: unknown; asked?: unknown; created_at: string };
/** A photo of this very dish, one of a similar dish, or null when none was found. */
export type SavedPhotos = Record<string, string | { url: string; similar: true } | null>;
export type SavedArea = { town: string | null; budget: string | null; budget_euro: number | null };
/** What they thought of a dish, by its name: that stays the same when portions change. run: the kitchen run it came from. */
export type SavedRatings = Record<string, { v: Rating; day: string; run?: string }>;
export type SavedKitchen = { have?: string[]; love?: string[]; updated?: string };

/**
 * A recipe's id on the client page: its meal and exact ingredients. Fixing a
 * recipe's name or method keeps the client's swaps; a new recipe gets a new id.
 */
export function recipeKeys(recipes: Recipe[]): string[] {
  const seen = new Map<string, number>();
  return recipes.map((r) => {
    const base = createHash('sha256').update(`${r.slot}|${r.fit.items.map((i) => `${i.ingredientId}:${i.grams}`).join(',')}`).digest('hex').slice(0, 12);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  });
}

/** The foods they like in a recipe, the main ones first. */
function likedIn(r: Recipe, liked: Set<string>): string[] {
  const rank = (id: string) => (id === r.mainProteinId ? 0 : id === r.mainCarbId ? 1 : 2);
  return r.fit.items.map((i) => i.ingredientId).filter((id) => liked.has(id)).sort((a, b) => rank(a) - rank(b));
}

/** A run that never finished counts as failed after this long. */
export const RUN_LIMIT_MS = 6 * 60_000;
/** After this long no more photos are coming. */
const PHOTOS_MS = 8 * 60_000;
/** One run is four options for one meal. */
export const RUNS_A_DAY = 9;
export const RUNS_A_WEEK = 24;
/** Kitchen recipes stay on the page this long. One they love stays for good. */
export const KEEP_DAYS = 28;
export function runsLeft(runs: { created_at: string }[], now: number): number {
  const since = (ms: number) => runs.filter((r) => Date.parse(r.created_at) > now - ms).length;
  return Math.max(0, Math.min(RUNS_A_DAY - since(86_400_000), RUNS_A_WEEK - since(7 * 86_400_000)));
}

export function buildClientPlan(p: { planId: string; state: PlanState; saved: SavedMeal[]; training: string | null; today: string; kitchen?: SavedKitchen | null; runs?: KitchenRun[]; now?: number; area?: SavedArea; cooking?: string | null; time?: string | null; bands?: Bands; ratings?: SavedRatings }): ClientPlan {
  const { state, today, bands = allBands(), ratings = {} } = p;
  const keys = recipeKeys(state.recipes!);
  // Only Vitality's own form asks what they enjoy in a way we can repeat back to them.
  const personal = state.intake!.personal;
  const liked = new Set(personal ? state.intake!.rules.preferredIngredientIds : []);
  const nameOf = (id: string) => plain(INGREDIENT_BY_ID.get(id)!.name);
  const why = (r: Recipe) => {
    if (r.basedOn) return `Your ${r.basedOn}, made to fit your plan.`;
    // The protein they like, then a liked food the dish is named after (smoked salmon for someone who likes salmon), then the rest.
    const inDish = likedIn(r, liked);
    const inName = [...liked].find((id) => id !== r.mainCarbId && r.name.toLowerCase().includes(nameOf(id).toLowerCase()));
    const food = inDish[0] === r.mainProteinId ? inDish[0] : (inName ?? inDish[0]);
    return food ? `Picked because you like ${nameOf(food)}.` : null;
  };
  const slotNames = new Set<string>(state.targets!.meals.map((m) => m.slot));
  const uses = new Map<string, number>();
  // Counted by everyday name, so three kinds of Greek yoghurt are one food. What the dish is built on counts most.
  for (const r of state.recipes!) new Set(likedIn(r, liked).map((id) => (id === r.mainProteinId ? `3${nameOf(id)}` : `1${nameOf(id)}`))).forEach((x) => uses.set(x.slice(1), (uses.get(x.slice(1)) ?? 0) + Number(x[0])));
  const likes = [...uses].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);

  const view = (r: Recipe, key: string, photo: Pick<ClientRecipe, 'photo' | 'similar'>, extra: Pick<ClientRecipe, 'why' | 'kitchen'>): ClientRecipe => {
    const d = r.fit.nutrition.display;
    return {
      key, slot: r.slot, name: r.name,
      ...photo, minutes: r.minutes ?? null, ...extra,
      kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat,
      ingredients: r.fit.nutrition.items.map((it) => {
        const ing = INGREDIENT_BY_ID.get(it.ingredientId)!;
        return { id: it.ingredientId, food: foodKey(ing), name: it.name, group: ing.category, grams: it.grams < 5 ? null : it.grams, cost: bands[it.ingredientId] ?? 'low' };
      }),
      steps: stepsOf(r), rating: ratings[r.name]?.v ?? null,
    };
  };
  const recipes = state.recipes!.map((r, i) => view(r, keys[i], { photo: state.photos?.[r.name]?.url ?? null, similar: false }, { why: why(r), kitchen: null }));

  // ── my kitchen ──────────────────────────────────────────────────────────
  const mine = kitchenIngredients(state.intake!.rules);
  const canHave = new Set(mine.map((i) => i.id));
  const foods = foodsFrom(mine);
  const known = (list: unknown) => (Array.isArray(list) ? foods.filter((f) => list.includes(f.key)).map((f) => f.key) : []);
  const have = known(p.kitchen?.updated ? p.kitchen.have : [...liked].map((id) => foodKey(INGREDIENT_BY_ID.get(id)!)));
  const atHome = mine.filter((i) => have.includes(foodKey(i))).map((i) => i.id);
  const runs = [...(p.runs ?? [])].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const now = p.now ?? Date.now();
  const missing = (r: Recipe, buying: string[]) => {
    const not = toBuy(r, atHome);
    return { toBuy: not.filter((id) => !buying.includes(id)).map(nameOf), listed: not.filter((id) => buying.includes(id)).map(nameOf) };
  };
  const isOld = (r: KitchenRun) => Date.parse(r.created_at) < now - KEEP_DAYS * 86_400_000;
  const making = runs.filter((r) => r.status === 'making' && Date.parse(r.created_at) > now - RUN_LIMIT_MS).map((r) => r.slot as ClientMeal['slot']);
  // The last try for each meal, and the last one that worked.
  const last = slotNames.size ? [...slotNames].flatMap((s) => runs.find((r) => r.slot === s) ?? []) : [];
  const newest = new Set([...slotNames].flatMap((s) => runs.find((r) => r.slot === s && r.status === 'done' && !isOld(r))?.id ?? []));
  // No photo of its own: one from their approved plan built on the same two foods, breakfast for breakfast, or none at all.
  // Never the same one twice for a meal.
  const shown = new Set<string>();
  const alike = (r: Recipe): string | null => {
    const fits = state.recipes!.filter((x) => x.mainProteinId === r.mainProteinId && x.mainCarbId === r.mainCarbId && (x.slot === 'breakfast') === (r.slot === 'breakfast'));
    return fits.map((x) => state.photos?.[x.name]?.url).find((url) => url && !shown.has(`${r.slot}|${url}`)) ?? null;
  };
  const theirs = new Set(recipes.map((r) => r.key));
  for (const run of runs) {
    const list = (run.recipes ?? []) as Recipe[];
    const photos = (run.photos ?? {}) as SavedPhotos;
    recipeKeys(list).forEach((key, i) => {
      const r = list[i];
      if (isOld(run) && ratings[r.name]?.v !== 'love') return;
      // Checked when it was written; the food rules are checked once more here, every time.
      if (theirs.has(key) || !slotNames.has(r.slot) || !r.fit.items.every((it) => canHave.has(it.ingredientId))) return;
      theirs.add(key);
      const own = photos[r.name];
      // Still looking: wait for its own photo rather than show another one first.
      const looking = own === undefined && Date.parse(run.created_at) > now - PHOTOS_MS;
      const photo = typeof own === 'string' ? { photo: own, similar: false } : { photo: own?.url ?? (looking ? null : alike(r)), similar: true };
      if (photo.photo) shown.add(`${r.slot}|${photo.photo}`);
      recipes.push(view(r, key, photo.photo ? photo : { photo: null, similar: false }, { why: null, kitchen: { made: maltaToday(new Date(run.created_at)), ...missing(r, (run.asked as { buying?: string[] } | null)?.buying ?? []), latest: newest.has(run.id), looking } }));
    });
  }

  const slots = state.targets!.meals.map((m) => ({ slot: m.slot, label: m.label, kcal: m.kcal }));
  const week = fillWeek(slots.map((s) => state.recipes!.flatMap((r, i) => (r.slot === s.slot ? [{ key: keys[i], mainProteinId: r.mainProteinId }] : []))));
  const saved = new Map(p.saved.map((s) => [`${s.day}|${s.slot}`, s]));
  const out = eatingOut(state.intake!.rules);
  const orders = new Set(out.flatMap((o) => o.orders.map((x) => x.key)));

  // A dish they said isn't for them leaves the days it was planned on, from the day they said so. Its place goes to
  // another of the plan's own dishes, not the one from the day before or after when there's a choice.
  const planned = (i: number, date: string): string => {
    const at = weekday(date);
    const key = week[i][at];
    const said = ratings[recipes.find((r) => r.key === key)!.name];
    if (said?.v !== 'no' || date < said.day) return key;
    const others = recipes.filter((r) => !r.kitchen && r.slot === slots[i].slot && r.rating !== 'no');
    const next = [week[i][(at + 6) % 7], week[i][(at + 1) % 7]];
    const good = others.filter((r) => !next.includes(r.key));
    const from = good.length ? good : others;
    return from.length ? from[at % from.length].key : key;
  };
  const days = [...weekOf(today), ...weekOf(plusDays(today, 7))].map((date) => ({
    date,
    extra: toHad(saved.get(`${date}|${EXTRA}`)?.had), water: saved.get(`${date}|${EXTRA}`)?.water ?? 0,
    meals: slots.map((s, i): ClientMeal => {
      const row = saved.get(`${date}|${s.slot}`);
      // After a rebuild the old plan's recipes are gone: a swap only counts if it
      // was made on this plan and still points at one of its recipes. Eating out,
      // eaten ticks and "something else" don't depend on the recipe, so they stay.
      const swapOk = row?.choice === EATING_OUT || (row?.choice_plan_id === p.planId && recipes.some((r) => r.key === row.choice && r.slot === s.slot));
      return { slot: s.slot, choice: swapOk ? row!.choice! : planned(i, date), eaten: row?.eaten ?? false,
        other: row && !row.eaten && isOtherSize(row.other) ? { size: row.other, note: row.other_note, kcal: row.other_kcal ?? 0 } : null,
        had: row && (row.eaten || row.other === 'tracked') ? toHad(row.had) : null,
        order: row?.choice === EATING_OUT && row.out_order && orders.has(row.out_order) ? row.out_order : null };
    }),
  }));

  return {
    firstName: state.intake!.firstName,
    likes,
    usualTraining: personal?.usualTraining ?? null,
    today, slots, recipes, days,
    training: (TRAINING_TIMES as readonly string[]).includes(p.training ?? '') ? (p.training as TrainingTime) : null,
    kitchen: {
      foods, have, love: p.kitchen?.updated ? known(p.kitchen.love).filter((k) => have.includes(k)) : have,
      updated: p.kitchen?.updated ?? null,
      making,
      failed: last.filter((r) => r.status !== 'done' && !making.includes(r.slot as ClientMeal['slot']) && Date.parse(r.created_at) > now - 3_600_000).map((r) => r.slot as ClientMeal['slot']),
      cooking: isCooking(p.cooking) ? p.cooking : cookingFromForm(personal?.brief ?? [], state.intake!.cookingTime ?? ''),
      time: isCookTime(p.time) ? p.time : timeFromForm(state.intake!.cookingTime ?? ''),
      left: runsLeft(runs, now),
    },
    area: {
      town: p.area?.town && islandOf(p.area.town) ? p.area.town : null,
      budget: isLevel(p.area?.budget) ? p.area.budget : levelFromForm(personal?.brief ?? []),
      euro: isLevel(p.area?.budget) ? p.area.budget_euro : null,
    },
    shops: [], shopId: null, bought: [], paid: {},
    progress: { checkins: [], goalKg: null, weight: false, meals: 0, charged: 0, fullDays: 0, portions: null },
    out, sessions: [], routines: [], history: [], usuals: [],
  };
}
