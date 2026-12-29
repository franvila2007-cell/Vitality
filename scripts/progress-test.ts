// Tests for cooking time, check-ins, the roadmap, new portions, cooking guides
// and meal prep on Vitality plan pages: npx tsx scripts/progress-test.ts
// Made-up clients in memory; nothing live is read or written.
import { createClient } from '@supabase/supabase-js';
import { progressForCoach, updatePortions } from '../src/lib/clientPlan/adjust';
import { GUIDES, guidesFor } from '../src/lib/clientPlan/howto';
import { makeKitchenRecipes } from '../src/lib/clientPlan/kitchenRuns';
import { keepsDays, prepFor } from '../src/lib/clientPlan/prep';
import { countMeals, looksWrong, parseKg, roadmap, steadyKg, tooLow, towardsGoal, type CheckIn } from '../src/lib/clientPlan/progress';
import { activeLinkPath, openPlan, PlanSaveError, savePlanAction, turnLinkOn } from '../src/lib/clientPlan/server';
import { maltaToday, plusDays } from '../src/lib/clientPlan/week';
import { cookingProblems, inTime, timeFromForm } from '../src/lib/mealPlan/cooking';
import { allowedIngredients, type FoodRules } from '../src/lib/mealPlan/intake';
import { kitchenPrompt, type KitchenAsk } from '../src/lib/mealPlan/kitchen';
import { fitPortions, INGREDIENT_BY_ID, type RecipeItem } from '../src/lib/mealPlan/nutrition';
import type { Recipe } from '../src/lib/mealPlan/recipes';
import { calculateTargets, type MealTarget, type TargetsInput } from '../src/lib/mealPlan/targets';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : extra); };

const rules: FoodRules = { excludedTags: [], excludedIngredientIds: [], excludedTerms: [], avoidDishStyles: [], preferredIngredientIds: ['eggs'], exclusionNote: 'secret-note', unclear: [] };
const body = (over: Partial<TargetsInput> = {}): TargetsInput => ({ sex: 'Male', age: 30, heightCm: 187, weightKg: 91.7, sessionsPerWeek: 4, mealsPerDay: 3, hasMedicalCondition: false, takesMedication: false, fatLossGoal: true, ...over });
const veg: RecipeItem[] = [{ ingredientId: 'butter', grams: 24, role: 'fixed' }, { ingredientId: 'courgette', grams: 150, role: 'fixed' }];
const dish = (m: MealTarget, name: string, protein: string, carb = 'potatoes', extra: Partial<Recipe> = {}): Recipe => ({
  slot: m.slot, name, method: 'Cook everything through and serve.', photoQuery: 'x', mainProteinId: protein, mainCarbId: carb,
  fit: fitPortions([{ ingredientId: protein, grams: 250, role: 'protein' }, { ingredientId: carb, grams: 300, role: 'carb' }, ...veg], m), ...extra,
});
const PROTEINS = ['chicken_breast', 'salmon', 'turkey_mince', 'sirloin_steak'];
const planState = (b: TargetsInput) => {
  const targets = calculateTargets(b);
  const recipes = targets.meals.flatMap((m) => PROTEINS.map((p) => dish(m, `${m.label} ${p}`, p)));
  const photos = Object.fromEntries(recipes.map((r) => [r.name, { url: `https://x.test/${r.name.replaceAll(' ', '-')}.jpg`, source: 'pixabay', sourceId: '1', pageUrl: '', photographer: null }]));
  return { intake: { firstName: 'Alex', fullName: 'Alex Secretsurname', targets: b, rules, cookingTime: 'Under 15 minutes', mealStyle: '', flags: [], personal: { brief: [], dishes: [], usualTraining: null } }, targets, recipes, photos };
};

async function main() {
  const targets = calculateTargets(body());
  const meal = targets.meals[0];

  // ── cooking time ────────────────────────────────────────────────────────
  const timed = (minutes: number, over: Partial<Recipe> = {}) => dish(meal, 'T', 'chicken_breast', 'couscous', { minutes, steps: [{ text: 'Fry for 6 minutes.', minutes: 6 }], ...over });
  check('ten minutes means ten minutes', !cookingProblems(timed(10), 'medium', 'quick').length && cookingProblems(timed(15), 'medium', 'quick').length === 1);
  check('each choice keeps to its own range', !cookingProblems(timed(25), 'medium', 'half').length && cookingProblems(timed(25), 'medium', 'hour').length === 1 && !cookingProblems(timed(50), 'medium', 'hour').length);
  check('a dish with no total time is refused once a time is picked', cookingProblems(timed(0, { minutes: undefined }), 'medium', 'half').length === 1);
  check('raw potatoes can’t be ready in ten minutes', cookingProblems(dish(meal, 'P', 'chicken_breast', 'potatoes', { minutes: 10 }), 'medium', 'quick').some((x) => x.includes('potatoes')) && !inTime('white_rice', 'quick') && inTime('white_rice', 'half'));
  check('a step can’t take longer than the dish', cookingProblems(timed(10, { steps: [{ text: 'Bake for 30 minutes.', minutes: 30 }] }), 'medium', 'quick').length > 0);
  check('the form’s answer is the start', timeFromForm('Under 15 minutes') === 'quick' && timeFromForm('15–30 minutes') === 'half' && timeFromForm('') === 'any');
  const ask = { intake: { ...planState(body()).intake, allowed: allowedIngredients(rules), usage: null } as unknown as KitchenAsk['intake'], meal, have: ['chicken_breast', 'potatoes', 'couscous', 'eggs'], love: [], avoid: [], cooking: 'medium' as const };
  const quick = kitchenPrompt({ ...ask, time: 'quick' });
  const raw = (id: string) => ({ recipes: [{ slot: meal.slot, name: 'x', steps: [{ text: 'a', minutes: null }], photo_query: '', total_minutes: 10, ingredients: [{ ingredient_id: id, grams: 100, role: 'carb' }] }] });
  check('the writer is told the time and never offered slow foods', quick.prompt.includes('5–10 min') && !quick.schema.safeParse(raw('potatoes')).success && quick.schema.safeParse(raw('couscous')).success === kitchenPrompt(ask).schema.safeParse(raw('potatoes')).success, quick.schema.safeParse(raw('couscous')).error);
  check('hunger shapes the recipes, never the calories', kitchenPrompt({ ...ask, hunger: 'hungry' }).prompt.includes('Same calories and protein') && !kitchenPrompt(ask).prompt.includes('hungry lately'));

  // ── progress rules ──────────────────────────────────────────────────────
  check('weights are read as people type them', parseKg('72,5') === 72.5 && parseKg(' 80 ') === 80 && parseKg('7') === null && parseKg('abc') === null && parseKg('900') === null && parseKg('') === null);
  check('slips and unsafe goals are caught', looksWrong(27.5, 72.5) && !looksWrong(70, 72.5) && tooLow(45, 170) && !tooLow(60, 170));
  const w = (day: string, kg: number | null): CheckIn => ({ day, kg, hunger: null, energy: null });
  check('one odd weight never decides', steadyKg([w('2026-12-01', 90)]) === null && steadyKg([w('2026-12-01', 90), w('2026-12-08', null), w('2026-12-15', 88)]) === 89);
  check('towards the goal works both ways', towardsGoal([w('a', 90), w('b', 85)], 80) === 0.5 && towardsGoal([w('a', 60), w('b', 62)], 64) === 0.5 && towardsGoal([w('a', 90), w('b', 92)], 80) === 0 && towardsGoal([], 80) === null);
  const ate = (day: string) => ({ day, eaten: true, other: null });
  const counted = countMeals([ate('1'), ate('1'), ate('5')], 2);
  check('meals and days only ever add up', counted.meals === 3 && counted.fullDays === 1, counted);
  const stops = roadmap({ checkins: [], meals: 3, charged: 1, fullDays: 1 });
  check('the road shows what’s done and what’s next', stops[0].done && stops[1].done && !stops[2].done && stops.length === 7);

  // ── the page ────────────────────────────────────────────────────────────
  const young = body({ age: 16 });
  const db: FakeDb = {
    meal_plan_links: [], meal_plan_client_meals: [], meal_plan_kitchen_runs: [], meal_plan_shopping: [], meal_plan_progress: [], meal_plan_training: [], shops: [], shop_products: [], shop_branches: [], food_costs: [],
    meal_plan_requests: [{ id: 'r1', source: 'vitality', answers: {} }, { id: 'r2', source: 'vitality', answers: {} }, { id: 'g1', source: 'iron-bodyfit', answers: {} }],
    meal_plans: [{ id: 'p1', request_id: 'r1', version: 1, status: 'ready', approved_at: 'x', state: planState(body()) }, { id: 'p2', request_id: 'r2', version: 1, status: 'ready', approved_at: 'x', state: planState(young) }, { id: 'gp', request_id: 'g1', version: 1, status: 'ready', approved_at: 'x', state: planState(body()) }],
  };
  const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
  await turnLinkOn(admin, 'r1'); await turnLinkOn(admin, 'r2');
  const tokens = await Promise.all(['r1', 'r2'].map(async (r) => (await activeLinkPath(admin, r))!.replace('/plan/', '')));
  const open = async (n = 0) => (await openPlan(admin, tokens[n]))!;
  const say = async (b: unknown, n = 0) => savePlanAction(admin, await open(n), b);
  const refused = async (f: () => Promise<unknown>) => { try { await f(); return false; } catch (e) { return e instanceof PlanSaveError || (e as Error).constructor.name === 'ReviewError'; } };
  const today = maltaToday();

  let p = (await open()).plan;
  check('no private weight, height or name on the page', !/91\.7|187|Secret|secret/.test(JSON.stringify(p)), JSON.stringify(p).match(/.{40}(91\.7|187|[Ss]ecret).{20}/)?.[0]);
  check('starts from the form’s cooking time; a new one is saved', p.kitchen.time === 'quick');
  await say({ action: 'time', time: 'hour' });
  check('cooking time is saved, odd ones refused', (await open()).plan.kitchen.time === 'hour' && await refused(() => say({ action: 'time', time: 'toString' })));
  await say({ action: 'checkin', kg: '91,2', hunger: 'hungry', energy: 'ok' });
  await say({ action: 'checkin', kg: '91.4', hunger: 'hungry', energy: 'great' });
  p = (await open()).plan;
  check('one check-in a day, the last one counts', p.progress.checkins.length === 1 && p.progress.checkins[0].kg === 91.4 && p.progress.checkins[0].energy === 'great', p.progress);
  check('empty, odd and impossible check-ins are refused', await refused(() => say({ action: 'checkin', kg: null, hunger: null, energy: null })) && await refused(() => say({ action: 'checkin', kg: '19', hunger: null, energy: null })) && await refused(() => say({ action: 'checkin', kg: 45, hunger: null, energy: null })) && await refused(() => say({ action: 'checkin', kg: null, hunger: 'constructor', energy: null })));
  await say({ action: 'goal', kg: 85 });
  check('a goal is saved; one below a healthy weight is refused', (await open()).plan.progress.goalKg === 85 && await refused(() => say({ action: 'goal', kg: 55 })));
  await say({ action: 'checkin', kg: null, hunger: 'right', energy: null }, 1);
  check('under 18: no weight, no goal, check-in still works', !(await open(1)).plan.progress.weight && (await open(1)).plan.progress.checkins.length === 1 && await refused(() => say({ action: 'checkin', kg: 60, hunger: null, energy: null }, 1)) && await refused(() => say({ action: 'goal', kg: 60 }, 1)));

  // ── photos of similar dishes ────────────────────────────────────────────
  const link = db.meal_plan_links.find((l) => l.request_id === 'r1')!.id;
  const kitchenDish = dish(meal, 'Kitchen turkey', 'turkey_mince', 'potatoes', { minutes: 50, fit: fitPortions([{ ingredientId: 'turkey_mince', grams: 250, role: 'protein' }, { ingredientId: 'potatoes', grams: 300, role: 'carb' }, { ingredientId: 'butter', grams: 24, role: 'fixed' }, { ingredientId: 'spinach', grams: 100, role: 'fixed' }], meal) });
  db.meal_plan_kitchen_runs.push({ id: 'k1', link_id: link, plan_id: 'p1', slot: meal.slot, status: 'done', recipes: [kitchenDish, dish(meal, 'Kitchen turkey two', 'turkey_mince', 'couscous'), dish(meal, 'Kitchen lamb', 'lamb_leg')], photos: { 'Kitchen turkey': null, 'Kitchen turkey two': null, 'Kitchen lamb': null }, usage: [], asked: {}, kitchen: { have: [] }, created_at: new Date().toISOString() });
  p = (await open()).plan;
  const k = p.recipes.filter((r) => r.kitchen);
  const urls = k.filter((r) => r.photo).map((r) => r.photo);
  check('no photo of its own: the same two foods from their plan, labelled, never twice in a meal', k.length === 3 && k[0].similar && k[0].photo!.includes('turkey_mince') && new Set(urls).size === urls.length && k.every((r) => r.similar === !!r.photo) && !k[2].photo, k.map((r) => [r.name, r.photo, r.similar]));
  check('the plan’s own photos are never called similar', p.recipes.filter((r) => !r.kitchen).every((r) => !r.similar));

  // ── hunger reaches the writer ───────────────────────────────────────────
  await say({ action: 'kitchen', have: ['chicken-breast', 'eggs', 'potatoes', 'butter', 'courgette', 'couscous'], love: [] });
  const run = (await say({ action: 'cook_from_kitchen', slot: targets.meals[1].slot })) as { kitchenRuns: string[] };
  let got: KitchenAsk | null = null;
  await makeKitchenRecipes(admin, run.kitchenRuns[0], { write: async (a) => { got = a; return { recipes: [], usage: [] }; }, photo: async () => ({ options: [], photo: null }) }).catch(() => {});
  check('their time and how full they felt shape new recipes', got!.time === 'hour' && got!.hunger === 'hungry', got);
  db.meal_plan_kitchen_runs = db.meal_plan_kitchen_runs.filter((r) => r.id === 'k1');

  // ── new portions, only when the coach says so ───────────────────────────
  const at = (ago: number, kg: number) => ({ link_id: link, day: plusDays(today, -ago), weight_kg: kg, hunger: null, energy: null });
  db.meal_plan_progress = [...db.meal_plan_progress.filter((r) => r.link_id !== link), at(14, 91.5), at(7, 85.5), at(0, 85.1)];
  const before = JSON.stringify(db.meal_plans);
  let coach = await progressForCoach(admin, ['r1', 'r2']);
  const s = coach[0].suggestion!;
  check('the coach sees a suggestion from the plan’s own rules', coach.length === 2 && coach[0].requestId === 'r1' && s.toKg === 85.3 && s.toKcal === calculateTargets(body({ weightKg: 85.3 })).targetKcal && s.toKcal < s.fromKcal && coach[1].suggestion === null, coach.map((c) => c.suggestion));
  check('looking changes nothing', JSON.stringify(db.meal_plans) === before);
  const tomorrow = plusDays(today, 1);
  p = (await open()).plan;
  const pick = p.recipes.find((r) => r.name === 'Kitchen turkey')!;
  const other = p.recipes.find((r) => r.slot === meal.slot && r.name.includes('steak'))!;
  await say({ action: 'swap', day: tomorrow, slot: meal.slot, choice: pick.key });
  await say({ action: 'swap', day: plusDays(today, 2), slot: meal.slot, choice: other.key });
  check('an old screen can’t approve different numbers', await refused(() => updatePortions(admin, 'p1', s.toKcal + 50)) && JSON.stringify(db.meal_plans) === before);
  check('gym plans can’t be touched', await refused(() => updatePortions(admin, 'gp', s.toKcal)) && JSON.stringify(db.meal_plans) === before);
  await updatePortions(admin, 'p1', s.toKcal);
  p = (await open()).plan;
  const on = (d: string) => p.recipes.find((r) => r.key === p.days.find((x) => x.date === d)!.meals[0].choice)!.name;
  const now = db.meal_plans[0].state as ReturnType<typeof planState>;
  check('same dishes, new amounts, still approved', now.targets.targetKcal === s.toKcal && now.recipes.map((r) => r.name).join() === planState(body()).recipes.map((r) => r.name).join() && now.recipes.every((r) => r.fit.ok) && db.meal_plans[0].approved_at === 'x');
  check('their chosen meals stay chosen, kitchen ones too', on(tomorrow) === 'Kitchen turkey' && on(plusDays(today, 2)) === other.name, [on(tomorrow), on(plusDays(today, 2))]);
  check('kitchen dishes are in the new amounts', p.recipes.find((r) => r.name === 'Kitchen turkey')!.kcal <= calculateTargets(body({ weightKg: 85.3 })).meals[0].kcal * 1.08);
  check('the page says when, never the numbers behind it', p.progress.portions === today && !/fromKg|91\.7/.test(JSON.stringify(p)));
  coach = await progressForCoach(admin, ['r1']);
  check('no second suggestion for the same weights', coach[0].suggestion === null && await refused(() => updatePortions(admin, 'p1', s.toKcal)));

  // ── cooking guides and meal prep ────────────────────────────────────────
  check('every guide is for real foods', GUIDES.every((g) => g.ids.every((id) => INGREDIENT_BY_ID.has(id))), GUIDES.flatMap((g) => g.ids.filter((id) => !INGREDIENT_BY_ID.has(id))));
  check('guides match the dish', guidesFor({ ingredients: [{ id: 'potatoes', grams: 300 }, { id: 'chicken_breast', grams: 200 }] }).map((g) => g.key).join() === 'chicken,potatoes');
  const by = (part: string) => p.recipes.find((r) => r.name.includes(part))!;
  const withRice = { ...by('chicken_breast'), ingredients: [...by('chicken_breast').ingredients, { ...by('chicken_breast').ingredients[0], id: 'white_rice', group: 'carb' as never, grams: 80 }] };
  check('chicken keeps 2 days, with rice 1, fish and steak are fresh', keepsDays(by('chicken_breast')) === 2 && keepsDays(withRice) === 1 && keepsDays(by('salmon')) === 0 && keepsDays(by('steak')) === 0);
  const prep = prepFor(p);
  const all = [...prep.ahead.flatMap((a) => a.meals), ...prep.fresh];
  check('prep covers every meal of the next two days once, nothing later', all.length === 2 * targets.meals.length && all.every((m) => m.day > today && m.day <= plusDays(today, 2)), all.map((m) => [m.day, m.slot]));
  check('cooked today is always eaten in time', prep.ahead.every((a) => a.meals.every((m) => m.day <= plusDays(today, keepsDays(a.recipe)))) && prep.ahead.some((a) => a.recipe.name === 'Kitchen turkey'));
  check('eating it twice stays inside two days', prep.twice.every((t) => t.day === plusDays(today, 2) && keepsDays(t.from.recipe) === 2) && prep.twice.length > 0);

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('threw:', e instanceof Error ? e.stack : JSON.stringify(e)); process.exit(1); });
