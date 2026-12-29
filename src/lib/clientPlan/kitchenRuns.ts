// One press of "Make my recipes" on the client's plan page: starting it, doing
// the work after the page has had its answer, and reading the results back.
// Server-only.
import { cookingFromForm, isCooking, type Cooking, type CookTime } from '@/lib/mealPlan/cooking';
import { kitchenIngredients } from '@/lib/mealPlan/intake';
import { kitchenRecipes } from '@/lib/mealPlan/kitchen';
import { isProtein } from '@/lib/mealPlan/kitchenFoods';
import { findPhoto } from '@/lib/mealPlan/photos';
import { hydrate, type PlanState } from '@/lib/mealPlan/pipeline';
import type { ClaudeUsage } from '@/lib/mealPlan/claude';
import type { MealSlot } from '@/lib/mealPlan/targets';
import type { createAdminClient } from '@/lib/supabase/admin';
import { isLevel, levelFromForm } from './budget';
import { plateProduct, shoppingList, shoppingWeek } from './shopping';
import { PlanSaveError } from './errors';
import { foodKey } from './foods';
import { KITCHEN_MIN_FOODS, type ClientPlan } from './plan';
import { foodBands, pricesFor } from './shops';
import { maltaToday, plusDays } from './week';
import { KEEP_DAYS, RUN_LIMIT_MS, type KitchenRun, type SavedKitchen, type SavedPhotos, type SavedRatings } from './view';

type Admin = ReturnType<typeof createAdminClient>;

/** also: older runs that hold a dish they love */
export async function kitchenRuns(admin: Admin, linkId: string, also: string[] = []): Promise<(KitchenRun & { plan_id: string })[]> {
  const since = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  const runs = () => admin.from('meal_plan_kitchen_runs').select('id, plan_id, slot, status, recipes, photos, asked, created_at').eq('link_id', linkId);
  const [recent, loved] = await Promise.all([runs().gte('created_at', since), also.length ? runs().in('id', also).lt('created_at', since) : null]);
  if (recent.error) throw recent.error;
  if (loved?.error) throw loved.error;
  return [...recent.data, ...(loved?.data ?? [])];
}

const failRun = async (admin: Admin, id: string) => {
  const { error } = await admin.from('meal_plan_kitchen_runs').update({ status: 'failed' }).eq('id', id).eq('status', 'making');
  if (error) throw error;
};

type Asked = { cooking?: Cooking; time?: CookTime; buying?: string[]; turnedDown?: string[] };

/** Books a run for each meal; the recipes are written by makeKitchenRecipes. */
export async function startKitchen(admin: Admin, open: { linkId: string; planId: string; plan: ClientPlan }, slots: MealSlot[]): Promise<string[]> {
  const { linkId, planId, plan } = open;
  const { kitchen } = plan;
  if (!kitchen.updated || kitchen.have.length < KITCHEN_MIN_FOODS) throw new PlanSaveError(`Pick at least ${KITCHEN_MIN_FOODS} foods first.`);
  if (slots.some((s) => kitchen.making.includes(s))) throw new PlanSaveError('We’re already writing your recipes.');
  // Limits count every run on this link, those made before a rebuild included.
  if (kitchen.left < slots.length) throw new PlanSaveError(kitchen.left ? 'You have a few new recipes left today. Pick one meal at a time.' : 'That’s all the new recipes for now. Come back tomorrow.');
  // A run that died half way would block the next one.
  const { data: stuck, error: stuckError } = await admin.from('meal_plan_kitchen_runs').select('id, created_at').eq('link_id', linkId).eq('status', 'making');
  if (stuckError) throw stuckError;
  for (const r of stuck) if (Date.parse(r.created_at) < Date.now() - RUN_LIMIT_MS) await failRun(admin, r.id);

  // Everything on this week's list will be in the house, so it can be cooked with.
  const buying = shoppingList(plan, shoppingWeek(plan.today)).filter((i) => !kitchen.have.includes(i.food)).map((i) => i.id);
  const onADay = new Set(plan.days.flatMap((d) => d.meals.map((m) => m.choice)));
  const rows = slots.map((slot) => ({
    id: crypto.randomUUID(), link_id: linkId, plan_id: planId, slot,
    asked: { cooking: kitchen.cooking, time: kitchen.time, buying, turnedDown: plan.recipes.filter((r) => r.slot === slot && r.kitchen?.latest && !onADay.has(r.key)).map((r) => r.name) } satisfies Asked,
  }));
  const { error } = await admin.from('meal_plan_kitchen_runs').insert(rows);
  // The database allows one unfinished run per meal: a double tap lands here.
  if (error?.code === '23505') throw new PlanSaveError('We’re already writing your recipes.');
  if (error) throw error;
  return rows.map((r) => r.id);
}

/** Writes the recipes, saves them as soon as they pass their checks, then looks for a real photo of each. Never throws. */
export async function makeKitchenRecipes(admin: Admin, runId: string, opts: { deadline?: number; write?: typeof kitchenRecipes; photo?: typeof findPhoto } = {}): Promise<void> {
  const { write = kitchenRecipes, photo = findPhoto, deadline = Infinity } = opts;
  try {
    const { data: run, error } = await admin.from('meal_plan_kitchen_runs').select('id, link_id, plan_id, slot, asked').eq('id', runId).single();
    if (error) throw error;
    const [link, plan, before, bands, felt] = await Promise.all([
      admin.from('meal_plan_links').select('kitchen, budget, budget_euro, cooking, shop_id, brands, ratings').eq('id', run.link_id).single(),
      admin.from('meal_plans').select('state').eq('id', run.plan_id).single(),
      kitchenRuns(admin, run.link_id),
      foodBands(admin),
      admin.from('meal_plan_progress').select('hunger').eq('link_id', run.link_id).gte('day', plusDays(maltaToday(), -10)).not('hunger', 'is', null).order('day', { ascending: false }).limit(1),
    ]);
    if (link.error) throw link.error;
    if (plan.error) throw plan.error;
    const state = plan.data.state as PlanState;
    const intake = hydrate(state.intake!);
    const { have = [], love = [] } = (link.data.kitchen ?? {}) as SavedKitchen;
    const ids = (keys: string[]) => kitchenIngredients(intake.rules).filter((i) => keys.includes(foodKey(i))).map((i) => i.id);
    const home = ids(have);
    const level = isLevel(link.data.budget) ? link.data.budget : levelFromForm(intake.personal?.brief ?? []);
    const budget = level === 'low' || level === 'medium' ? { level, costly: Object.keys(bands).filter((id) => bands[id] === 'high') } : undefined;
    const meal = state.targets!.meals.find((m) => m.slot === run.slot)!;
    const asked = (run.asked ?? {}) as Asked;
    const mayHave = new Set(kitchenIngredients(intake.rules).map((i) => i.id));
    const buying = (asked.buying ?? []).filter((id) => mayHave.has(id) && !home.includes(id));
    const cooking = asked.cooking ?? (isCooking(link.data.cooking) ? link.data.cooking : cookingFromForm(intake.personal?.brief ?? [], intake.cookingTime));
    const hunger = felt.data?.[0]?.hunger;
    // Real prices only: with none, budget works from what foods usually cost.
    const shops = await pricesFor(admin, [...mayHave], maltaToday(), link.data.brands);
    const shop = shops.find((s) => s.id === link.data.shop_id) ?? shops[0];
    const dayKcal = state.targets!.meals.reduce((s, m) => s + m.kcal, 0);
    const prices = shop && {
      shop: shop.name,
      perGram: Object.fromEntries([...new Set(shop.prices.map((p) => p.id))].map((id) => { const p = plateProduct(shop, id)!; return [id, p.cents / p.packG]; })),
      // This meal's share of what they said they spend, by its share of the day's calories.
      most: link.data.budget_euro ? Math.round(((link.data.budget_euro * 100) / 7) * (meal.kcal / dayKcal)) : null,
    };
    const said = Object.entries((link.data.ratings ?? {}) as SavedRatings).sort(([, a], [, b]) => b.day.localeCompare(a.day));
    const dishes = (v: 'love' | 'no') => said.filter(([, r]) => r.v === v).map(([name]) => name).slice(0, 15);
    const made = [...home, ...buying].some(isProtein)
      ? await write({ intake, meal, have: home, love: ids(love), budget, cooking, time: asked.time, hunger: hunger === 'hungry' || hunger === 'full' ? hunger : null, buying, turnedDown: asked.turnedDown, loved: dishes('love'), disliked: dishes('no'), prices, avoid: [...state.recipes!, ...before.flatMap((r) => (r.recipes ?? []) as { name: string }[])].map((r) => r.name) })
      : { recipes: [], usage: [] };

    const usage: ClaudeUsage[] = made.usage;
    const save = async (values: { status?: string; photos?: SavedPhotos }) => {
      const { error: saveError } = await admin.from('meal_plan_kitchen_runs').update({ ...values, recipes: made.recipes as never, usage: usage as never }).eq('id', runId);
      if (saveError) throw saveError;
    };
    await save({ status: made.recipes.length ? 'done' : 'failed' });

    const photos: SavedPhotos = {};
    for (const r of made.recipes) {
      if (Date.now() > deadline - 60_000) break;
      const found = await photo(admin, run.plan_id, r, intake.rules, usage, true).catch(() => null);
      photos[r.name] = found?.photo ? (found.photo.match ? { url: found.photo.url, similar: true } : found.photo.url) : null;
      await save({ photos });
    }
  } catch (err) {
    console.error('kitchen recipes failed', { runId, message: err instanceof Error ? err.message : String(err) });
    await failRun(admin, runId).catch(() => {});
  }
}

/** What a client has made from their kitchen, for the coach to read. */
export async function kitchenForCoach(admin: Admin, requestId: string): Promise<{ day: string; slot: string; name: string; kcal: number; protein: number }[]> {
  const { data: link, error } = await admin.from('meal_plan_links').select('id').eq('request_id', requestId).maybeSingle();
  if (error) throw error;
  if (!link) return [];
  type Saved = { name: string; slot: string; fit: { nutrition: { display: { kcal: number; protein: number } } } };
  return (await kitchenRuns(admin, link.id)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .flatMap((run) => ((run.recipes ?? []) as Saved[]).map((r) => ({ day: run.created_at.slice(0, 10), slot: r.slot, name: r.name, ...r.fit.nutrition.display })));
}
