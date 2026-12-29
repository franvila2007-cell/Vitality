// Tests for "My kitchen", the shopping list and shop prices on Vitality plan
// pages: npx tsx scripts/kitchen-test.ts
// Made-up plans, shops and prices in memory; nothing live is read or written.
import type { askClaude } from '../src/lib/mealPlan/claude';
import { createClient } from '@supabase/supabase-js';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { kitchenForCoach, makeKitchenRecipes } from '../src/lib/clientPlan/kitchenRuns';
import { activeLinkPath, openPlan, PlanSaveError, savePlanAction, turnLinkOn } from '../src/lib/clientPlan/server';
import { MALTA_INGREDIENTS } from '../src/lib/mealPlan/ingredientsMalta';
import { INGREDIENTS as LIBRARY } from '../src/lib/mealPlan/ingredients.data';
import { boughtGrams, shopAmount, shopNeed } from '../src/lib/clientPlan/buy';
import { basket, brandsOf, compareShops, plateCost, productFor, shoppingList, shoppingWeek, type ClientShop } from '../src/lib/clientPlan/shopping';
import { mondayOf, plusDays } from '../src/lib/clientPlan/week';
import { allowedIngredients, kitchenIngredients, type FoodRules } from '../src/lib/mealPlan/intake';
import { cookingFromForm, cookingProblems, COOKING_LEVELS, COOKING_OPTIONS, cookingFromAnswer } from '../src/lib/mealPlan/cooking';
import { KITCHEN_RECIPES, kitchenProblems, kitchenPrompt, kitchenRecipes, type KitchenAsk } from '../src/lib/mealPlan/kitchen';
import { fitPortions, type RecipeItem } from '../src/lib/mealPlan/nutrition';
import type { Recipe } from '../src/lib/mealPlan/recipes';
import { calculateTargets } from '../src/lib/mealPlan/targets';
import { matchFood, parseCents, parsePack, parseTable, priceSheet, readPriceFile, suggested } from '../src/lib/shops/priceFile';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : extra); };

const rules = (r: Partial<FoodRules> = {}): FoodRules => ({ excludedTags: [], excludedIngredientIds: [], excludedTerms: [], avoidDishStyles: [], preferredIngredientIds: ['eggs', 'salmon'], exclusionNote: 'secret-note', unclear: [], ...r });
const targets = calculateTargets({ sex: 'Male', age: 30, heightCm: 187, weightKg: 91.7, sessionsPerWeek: 4, mealsPerDay: 2, hasMedicalCondition: false, takesMedication: false, fatLossGoal: true });
const meal = targets.meals[0];
const dish = (name: string, protein: string, extra: RecipeItem[] = [], method = 'Boil the potatoes. Grill the rest and serve.'): Recipe => ({
  slot: meal.slot, name, method, photoQuery: 'x', mainProteinId: protein, mainCarbId: 'white_rice',
  fit: fitPortions([{ ingredientId: protein, grams: 250, role: 'protein' }, { ingredientId: 'white_rice', grams: 120, role: 'carb' }, { ingredientId: 'butter', grams: 24, role: 'fixed' }, { ingredientId: 'courgette', grams: 150, role: 'fixed' }, { ingredientId: 'salt', grams: 2, role: 'fixed' }, ...extra], meal),
});
const plan = (r: FoodRules) => {
  const recipes = targets.meals.flatMap((m) => ['chicken_breast', 'cod', 'eggs', 'sirloin_steak'].map((p) => ({ ...dish(`${m.label} ${p}`, p), slot: m.slot, fit: fitPortions([{ ingredientId: p, grams: 250, role: 'protein' }, { ingredientId: 'potatoes', grams: 400, role: 'carb' }, { ingredientId: 'butter', grams: 10, role: 'fixed' }], m) })));
  return { intake: { firstName: 'Alex', fullName: 'Alex Secretsurname', targets: {}, rules: r, cookingTime: '30 min', mealStyle: '', flags: [], personal: { brief: ['Cooking for: Just me'], dishes: [], usualTraining: null } }, targets, recipes, photos: {} };
};

async function main() {
  // ── what may be offered ─────────────────────────────────────────────────
  const ids = (r: FoodRules) => new Set(kitchenIngredients(r).map((i) => i.id));
  check('Maltese foods are offered', ['lampuki', 'rabbit', 'swordfish', 'pumpkin'].every((x) => ids(rules()).has(x)));
  check('but never reach the shared list gym plans use', !allowedIngredients(rules()).some((i) => i.id === 'lampuki'));
  check('no fish means no lampuki; no meat means no rabbit', !ids(rules({ excludedTags: ['fish'] })).has('lampuki') && !ids(rules({ excludedTags: ['meat'] })).has('rabbit'));
  check('one fish left out by name holds back every Maltese fish', !ids(rules({ excludedIngredientIds: ['cod'] })).has('lampuki') && ids(rules({ excludedIngredientIds: ['cod'] })).has('rabbit'));
  check('an unclear food rule holds back all Maltese extras', !ids(rules({ unclear: ['?'] })).has('rabbit'));
  check('a word to avoid holds too', !ids(rules({ excludedTerms: ['rabbit'] })).has('rabbit'));

  // ── the checks on a written recipe ──────────────────────────────────────
  const r0 = rules({ excludedTags: ['shellfish'], excludedTerms: ['cheese'] });
  const ask = { intake: { ...plan(r0).intake, allowed: allowedIngredients(r0), usage: null } as unknown as KitchenAsk['intake'], meal, have: ['chicken_breast', 'lampuki', 'white_rice', 'butter', 'courgette'], love: ['lampuki'], avoid: ['Old dish'], cooking: 'medium' as const };
  const bad = (r: Recipe) => kitchenProblems(r, ask).length > 0;
  check('a good recipe passes, lampuki too', !bad(dish('Lampuki with Potatoes', 'lampuki')) && !bad(dish('Chicken with Potatoes', 'chicken_breast')), kitchenProblems(dish('Lampuki with Potatoes', 'lampuki'), ask));
  check('an excluded food is refused', bad(dish('Prawns with Potatoes', 'prawns')));
  check('a word they avoid is refused', bad(dish('Cheese Chicken', 'chicken_breast')));
  check('a main protein they don’t have is refused', bad(dish('Cod with Potatoes', 'cod')));
  const add = (n: string[]) => n.map((x) => ({ ingredientId: x, grams: 40, role: 'fixed' as const }));
  check('two foods to buy is fine, three is not', !bad(dish('Chicken A', 'chicken_breast', add(['carrots', 'onion']))) && bad(dish('Chicken B', 'chicken_breast', add(['carrots', 'onion', 'peas']))));
  check('frying in olive oil and clock times are refused', bad(dish('C', 'chicken_breast', [], 'Fry the chicken in olive oil.')) && bad(dish('D', 'chicken_breast', [], 'Eat at 8pm.')));
  const { prompt, schema } = kitchenPrompt(ask);
  check('the writer can’t even name a food outside their rules', !/prawns|squid_x/.test(prompt) && !schema.safeParse({ recipes: [{ slot: meal.slot, name: 'x', steps: [], photo_query: '', ingredients: [{ ingredient_id: 'prawns', grams: 1, role: 'protein' }] }] }).success);
  check('no surname or coach note goes to the writer', !/Secret|secret/.test(prompt));

  // ── how much they like to cook ──────────────────────────────────────────
  const steps = (n: number, minutes = 5) => Array.from({ length: n }, () => ({ text: `Bake for ${minutes} minutes.`, minutes }));
  const four = { ...dish('Four foods', 'chicken_breast', add(['carrots'])), steps: steps(3) };
  check('the bar limits foods, steps and minutes', cookingProblems(four, 'basic').length === 1 && !cookingProblems(four, 'easy').length && cookingProblems({ ...four, steps: steps(5) }, 'easy').length === 1 && cookingProblems({ ...four, steps: steps(3, 20) }, 'medium').length === 1 && !cookingProblems({ ...four, steps: steps(3, 20) }, 'chef').length);
  check('butter, oil and seasoning never count as foods', !cookingProblems({ ...dish('Three', 'chicken_breast'), steps: steps(2) }, 'basic').length);
  check('the writer is told the level they chose, not what the form said', kitchenPrompt({ ...ask, cooking: 'chef' }).prompt.includes('CHEF') && !kitchenPrompt({ ...ask, cooking: 'basic', intake: { ...ask.intake, personal: { brief: ['In the kitchen they are: very confident'], dishes: [], usualTraining: null } } as never }).prompt.includes('very confident'));
  check('older forms get a fair start', cookingFromForm(['In the kitchen they are: a beginner'], 'Under 15 minutes') === 'basic' && cookingFromForm([], '') === 'medium' && cookingFromForm(['In the kitchen they are: very confident'], '1 hour+') === 'chef');
  check('the form’s own question wins, every answer is understood', COOKING_LEVELS.every((l, i) => cookingFromAnswer(COOKING_OPTIONS[i]) === l) && cookingFromForm(['Cooking level they chose: BASIC. The simplest'], '1 hour+') === 'basic');
  check('foods on the shopping list count as at home', bad(dish('Cod', 'cod')) && !kitchenProblems(dish('Cod', 'cod'), { ...ask, buying: ['cod'] }).length);
  const noVeg = { ...dish('Plain chicken', 'chicken_breast'), fit: fitPortions([{ ingredientId: 'chicken_breast', grams: 250, role: 'protein' }, { ingredientId: 'white_rice', grams: 120, role: 'carb' }, { ingredientId: 'butter', grams: 24, role: 'fixed' }], meal) } as Recipe;
  check('lunch and dinner need vegetables or fruit', meal.slot === 'breakfast' || bad(noVeg));

  // ── four options ────────────────────────────────────────────────────────
  type Raw = { ingredient_id: string; grams: number; role: string }[];
  const raw = (name: string, protein: string, carb: string, extra: Raw = []) => ({ slot: meal.slot, name, steps: [{ text: 'Grill everything and serve.', minutes: null }], photo_query: 'x', ingredients: [{ ingredient_id: protein, grams: 250, role: 'protein' }, { ingredient_id: carb, grams: 120, role: 'carb' }, { ingredient_id: 'butter', grams: 24, role: 'fixed' }, { ingredient_id: 'courgette', grams: 150, role: 'fixed' }, ...extra] });
  const writer = (...answers: unknown[][]) => { const said: string[] = []; return { said, write: (async (a: { prompt: string }) => { said.push(a.prompt); const recipes = answers[said.length - 1]; if (!recipes) throw new Error('down'); return { data: { recipes }, usage: { model: 'x', inputTokens: 1, outputTokens: 1 } }; }) as unknown as typeof askClaude }; };
  const wide = { ...ask, have: ['chicken_breast', 'lampuki', 'rabbit', 'eggs', 'white_rice', 'potatoes', 'butter', 'courgette'] };
  const six = [raw('A', 'chicken_breast', 'white_rice'), raw('B', 'chicken_breast', 'white_rice'), raw('C', 'lampuki', 'white_rice'), raw('D', 'rabbit', 'white_rice'), raw('Old dish', 'chicken_breast', 'white_rice'), raw('E', 'lampuki', 'white_rice')];
  let w = writer(six);
  let got = await kitchenRecipes(wide, w.write);
  check('four options, the most different first, never a dish they have', w.said.length === 1 && got.recipes.length === KITCHEN_RECIPES && got.recipes.slice(0, 3).map((r) => r.name).join() === 'A,C,D' && !got.recipes.some((r) => r.name === 'Old dish'), got.recipes.map((r) => r.name));
  check('every option hits the calories and protein', got.recipes.every((r) => Math.abs(r.fit.nutrition.display.kcal - meal.kcal) <= meal.kcal * 0.1 && r.fit.nutrition.display.protein >= meal.protein * 0.8), got.recipes.map((r) => r.fit.nutrition.display));
  w = writer(six.slice(0, 2));
  check('good ones are kept when the second try fails', (await kitchenRecipes(wide, w.write)).recipes.length === 2 && w.said.length === 2 && w.said[1].includes('already accepted'));
  // Lampuki dishes cost more than the budget here, chicken doesn't.
  const prices = { shop: 'Test A', perGram: { chicken_breast: 0.5, white_rice: 0.1, butter: 1, courgette: 0.1, lampuki: 4, rabbit: 9 }, most: 250 };
  w = writer(six, six);
  got = await kitchenRecipes({ ...wide, prices }, w.write);
  check('real prices reach the writer and dear dishes come last, cheapest first', w.said[0].includes('€5.00 a kg') && w.said[0].includes('under about €2.50') && got.recipes.map((r) => r.mainProteinId).join() === 'chicken_breast,chicken_breast,lampuki,lampuki', got.recipes.map((r) => r.name));
  check('no prices, no euro in the prompt', !kitchenPrompt(ask).prompt.includes('€'));
  check('turned down dishes are named', kitchenPrompt({ ...ask, turnedDown: ['Boring rice'] }).prompt.includes('Boring rice'));

  // ── the client's page ───────────────────────────────────────────────────
  const db: FakeDb = {
    meal_plan_links: [], meal_plan_client_meals: [], meal_plan_kitchen_runs: [], meal_plan_shopping: [], meal_plan_progress: [], meal_plan_training: [],
    shops: [{ id: 'a', name: 'Test A', live: true }, { id: 'b', name: 'Test B', live: false }], shop_products: [], shop_branches: [], food_costs: [],
    meal_plan_requests: [{ id: 'r1', source: 'vitality' }, { id: 'r2', source: 'vitality' }],
    meal_plans: [{ id: 'p1', request_id: 'r1', version: 1, status: 'ready', approved_at: 'x', state: plan(r0) }, { id: 'p2', request_id: 'r2', version: 1, status: 'ready', approved_at: 'x', state: plan(rules()) }],
  };
  const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
  const refused = async (f: () => Promise<unknown>) => { try { await f(); return false; } catch (e) { return e instanceof PlanSaveError; } };
  await turnLinkOn(admin, 'r1'); await turnLinkOn(admin, 'r2');
  const tokens = await Promise.all(['r1', 'r2'].map(async (r) => (await activeLinkPath(admin, r))!.replace('/plan/', '')));
  const open = async (n = 0) => (await openPlan(admin, tokens[n]))!;
  const say = async (body: unknown, n = 0) => savePlanAction(admin, await open(n), body);

  let p = (await open()).plan;
  check('starts from what they said they like, not saved yet', p.kitchen.have.includes('eggs') && p.kitchen.updated === null);
  check('foods they can’t have are not on the list', !p.kitchen.foods.some((f) => f.key === 'prawns') && p.kitchen.foods.some((f) => f.key === 'lampuki'));
  check('one Greek yoghurt, not three; no salt to tick', p.kitchen.foods.filter((f) => /yoghurt/i.test(f.name)).length === 1 && !p.kitchen.foods.some((f) => f.key === 'salt'));
  check('nothing private reaches the page', !/secret/i.test(JSON.stringify(p)));
  check('cooking before saving a kitchen is refused', await refused(() => say({ action: 'cook_from_kitchen', slot: meal.slot })));
  check('foods off their list are refused', await refused(() => say({ action: 'kitchen', have: ['prawns'], love: [] })) && await refused(() => say({ action: 'kitchen', have: 'eggs', love: [] })));
  const have = ['chicken-breast', 'lampuki', 'rice', 'butter', 'courgette', 'eggs'];
  await say({ action: 'kitchen', have, love: ['lampuki', 'broccoli'] });
  p = (await open()).plan;
  check('kitchen saved; loved foods are always foods at home', p.kitchen.have.length === 6 && p.kitchen.love.join() === 'lampuki' && p.kitchen.updated === p.today);

  const run = (await say({ action: 'cook_from_kitchen', slot: meal.slot })) as { kitchenRuns: string[] };
  check('a second tap while writing is refused', (await open()).plan.kitchen.making.join() === meal.slot && await refused(() => say({ action: 'cook_from_kitchen', slot: meal.slot })));
  let asked: KitchenAsk | null = null;
  const recipe = dish('Lampuki with Potatoes', 'lampuki', add(['carrots']));
  await makeKitchenRecipes(admin, run.kitchenRuns[0], { write: async (a) => { asked = a; return { recipes: [recipe, dish('Chicken with Potatoes', 'chicken_breast')], usage: [] }; }, photo: async (_a, _p, r) => ({ options: [], photo: { url: `https://x.test/${r.mainProteinId}.jpg`, source: 'pixabay', sourceId: '1', pageUrl: '', photographer: null, ...(r.mainProteinId === 'lampuki' ? {} : { match: 'close' as const }) } }) });
  check('the writer gets their foods and the dishes they already have', asked!.have.includes('lampuki') && asked!.love.join() === 'lampuki' && asked!.avoid.length === 8);
  p = (await open()).plan;
  const mine = p.recipes.filter((r) => r.kitchen);
  check('recipes show with what’s left to buy', mine.length === 2 && p.kitchen.making.length === 0 && mine[0].kitchen!.toBuy.join() === 'carrots' && mine[1].kitchen!.toBuy.length === 0, mine.map((m) => m.kitchen));
  const runRow = db.meal_plan_kitchen_runs[0]; const was = runRow.asked;
  runRow.asked = { buying: ['carrots'] };
  const onList = (await open()).plan.recipes.find((r) => r.kitchen)!.kitchen!;
  check('foods on the shopping list are not called extra shopping', onList.toBuy.length === 0 && onList.listed.join() === 'carrots', onList);
  runRow.asked = was;
  check('a photo of a similar dish is used and says so', !!mine[0].photo && !mine[0].similar && !!mine[1].photo && mine[1].similar);
  check('the week itself doesn’t change by itself', p.days.every((d) => d.meals.every((m) => !p.recipes.find((r) => r.key === m.choice)?.kitchen)));
  const tomorrow = plusDays(p.today, 1);
  await say({ action: 'swap', day: tomorrow, slot: meal.slot, choice: mine[0].key });
  check('a kitchen recipe can go on a day', (await open()).plan.days.find((d) => d.date === tomorrow)!.meals[0].choice === mine[0].key);
  check('but not on another client’s plan, or at another meal', await refused(() => say({ action: 'swap', day: tomorrow, slot: meal.slot, choice: mine[0].key }, 1)) && await refused(() => say({ action: 'swap', day: tomorrow, slot: targets.meals[1].slot, choice: mine[0].key })));
  check('the coach can read what was made', (await kitchenForCoach(admin, 'r1')).map((k) => k.name).join().includes('Lampuki'));

  // a saved recipe that breaks today's food rules never shows
  (db.meal_plan_kitchen_runs[0].recipes as Recipe[]).push(dish('Sneaky', 'prawns'));
  check('food rules are checked again every time the page opens', !(await open()).plan.recipes.some((r) => r.name === 'Sneaky'));
  // failure, limits, a run that died
  const second = (await say({ action: 'cook_from_kitchen', slot: meal.slot })) as { kitchenRuns: string[] };
  const quiet = console.error; console.error = () => {};
  await makeKitchenRecipes(admin, second.kitchenRuns[0], { write: async () => { throw new Error('model down'); } });
  console.error = quiet;
  check('a failure is said plainly and can be tried again', (await open()).plan.kitchen.failed.join() === meal.slot && !(await open()).plan.kitchen.making.length);
  check('the last good options stay on screen after a failed try', (await open()).plan.recipes.filter((r) => r.kitchen?.latest).length === 2);
  check('dishes not chosen are remembered as turned down', (db.meal_plan_kitchen_runs[1].asked as { turnedDown: string[] }).turnedDown.join() === 'Chicken with Potatoes');
  await say({ action: 'cook_from_kitchen', slot: meal.slot });
  db.meal_plan_kitchen_runs.at(-1)!.created_at = new Date(Date.now() - 10 * 60_000).toISOString();
  check('a run that died stops blocking', !(await refused(() => say({ action: 'cook_from_kitchen', slot: meal.slot }))));
  db.meal_plan_kitchen_runs.at(-1)!.status = 'done';
  const every = (await say({ action: 'cook_from_kitchen', slot: 'every' })) as { kitchenRuns: string[] };
  check('every meal at once, each one on its own', every.kitchenRuns.length === targets.meals.length && (await open()).plan.kitchen.making.length === targets.meals.length && await refused(() => say({ action: 'cook_from_kitchen', slot: targets.meals[1].slot })));
  db.meal_plan_kitchen_runs.forEach((r) => { if (r.status === 'making') r.status = 'done'; });
  await say({ action: 'cooking', level: 'basic' });
  check('the cooking level is saved, odd ones refused', (await open()).plan.kitchen.cooking === 'basic' && (await open(1)).plan.kitchen.cooking === 'medium' && await refused(() => say({ action: 'cooking', level: 'toString' })));
  while ((await open()).plan.kitchen.left > 1) { await say({ action: 'cook_from_kitchen', slot: meal.slot }); db.meal_plan_kitchen_runs.at(-1)!.status = 'done'; }
  check('one left is not enough for every meal', await refused(() => say({ action: 'cook_from_kitchen', slot: 'every' })));
  await say({ action: 'cook_from_kitchen', slot: meal.slot }); db.meal_plan_kitchen_runs.at(-1)!.status = 'done';
  check('nine meals a day is the limit', (await open()).plan.kitchen.left === 0 && await refused(() => say({ action: 'cook_from_kitchen', slot: meal.slot })));
  db.meal_plans.push({ id: 'p1b', request_id: 'r1', version: 2, status: 'ready', approved_at: 'x', state: plan(rules()) });
  p = (await open()).plan;
  check('after a rebuild old kitchen recipes go, the ticked foods and the limit stay', !p.recipes.some((r) => r.kitchen) && p.kitchen.have.length === 6 && p.kitchen.left === 0 && p.days.every((d) => d.meals.every((m) => p.recipes.some((r) => r.key === m.choice))));

  // ── shopping ────────────────────────────────────────────────────────────
  const next = plusDays(mondayOf(p.today), 7);
  const list = shoppingList(p, next);
  const by = (name: string) => p.days.filter((d) => mondayOf(d.date) === next).flatMap((d) => d.meals).reduce((s, m) => s + (p.recipes.find((r) => r.key === m.choice)!.ingredients.find((i) => i.id === name)?.grams ?? 0), 0);
  check('next week adds up every meal', ['potatoes', 'chicken_breast', 'butter'].every((x) => list.find((i) => i.id === x)!.grams === by(x)));
  const day = p.days.find((d) => mondayOf(d.date) === next)!;
  const without = { ...p, days: p.days.map((d) => (d !== day ? d : { ...d, meals: d.meals.map((m) => ({ ...m, choice: 'out' })) })) };
  check('eating out takes its food off the list', shoppingList(without, next).find((i) => i.id === 'potatoes')!.grams! < by('potatoes'));
  check('opens on next week on a Sunday only', shoppingWeek('2026-12-27') === '2026-12-28' && shoppingWeek('2026-12-26') === '2026-12-21');
  check('eggs are counted, kilos are kilos, pinches are a little', shopAmount({ id: 'eggs', grams: 260 }) === '6 eggs' && shopAmount({ id: 'x', grams: 1250 }) === '1.25 kg' && shopAmount({ id: 'x', grams: null }) === 'a little');
  const says = (id: string, grams: number | null, packG?: number) => shopAmount({ id, grams }, packG);
  check('counted the way people shop', [says('apple', 150), says('apple', 200), says('apple', 300), says('greek_yoghurt_0', 420), says('chicken_breast', 380), says('chickpeas', 300), says('lemon_juice', 20), says('garlic', null), says('sourdough', 700)].join() === '1 apple,1 apple,2 apples,1 tub,400 g,2 tins,1 lemon,1 bulb,2 loaves');
  check('no second tin for a spoonful', says('chickpeas', 250) === '1 tin');
  check('packs follow the shop they chose', says('greek_yoghurt_0', 420, 150) === '3 tubs' && says('apple', 300, 1000) === '2 apples');
  check('the exact amount stays next to it', shopNeed({ id: 'apple', grams: 150 }) === 'You need 150 g' && shopNeed({ id: 'salmon', grams: 180 }) === null);
  const everyFood = [...LIBRARY, ...MALTA_INGREDIENTS];
  check('fruit is never sold by a strange number of grams, and nobody is left short', everyFood.every((f) => [f.minG, f.maxG, f.maxG * 3].filter(Boolean).every((g) => !/\\b\\d*[1-9] g$/.test(says(f.id, g)) && (/ k?g$/.test(says(f.id, g)) ? boughtGrams(f.id, g) >= g - 10 : true))));
  if (process.argv.includes('--foods')) for (const f of everyFood) console.log(`      ${f.name}: ${[f.minG, f.maxG, f.maxG * 3].map((g) => `${g} g = ${says(f.id, g || null)}`).join(' | ')}`);
  await say({ action: 'bought', week: next, ingredient: 'potatoes', bought: true });
  check('ticks are kept per week', (await open()).plan.bought.join() === `${next}|potatoes`);
  await say({ action: 'bought', week: next, ingredient: 'potatoes', bought: false });
  check('and can be undone; odd weeks and foods are refused', !(await open()).plan.bought.length && await refused(() => say({ action: 'bought', week: plusDays(next, 1), ingredient: 'potatoes', bought: true })) && await refused(() => say({ action: 'bought', week: next, ingredient: 'gold', bought: true })));

  // ── prices ──────────────────────────────────────────────────────────────
  const price = (shop_id: string, ingredient_id: string, pack_g: number, price_cents: number, by_weight = false, checked_on = p.today) => db.shop_products.push({ shop_id, ingredient_id, name: `${ingredient_id} pack`, pack_g, price_cents, by_weight, checked_on });
  price('a', 'potatoes', 1000, 150, true); price('a', 'butter', 250, 300); price('a', 'eggs', 300, 200, false, plusDays(p.today, -90)); price('b', 'potatoes', 1000, 100);
  p = (await open()).plan;
  check('only live shops and fresh prices reach the client', p.shops.length === 1 && p.shops[0].prices.map((x) => x.id).sort().join() === 'butter,potatoes');
  const items = [{ id: 'potatoes', food: '', name: '', group: 'carb' as const, grams: 1500 }, { id: 'butter', food: '', name: '', group: 'fat' as const, grams: 300 }, { id: 'eggs', food: '', name: '', group: 'protein' as const, grams: 100 }, { id: 'salt', food: '', name: '', group: 'flavour' as const, grams: null }];
  const b = basket(p.shops[0], items);
  check('loose by the gram, packs whole, missing prices said', b.cents === Math.round(0.15 * boughtGrams('potatoes', 1500)) + 600 && b.missing.join() === 'eggs', b);
  check('a plate with a missing price has no cost', plateCost(p.shops[0], { ingredients: [{ id: 'eggs', food: '', name: '', group: 'protein', grams: 100, cost: 'low' }] }) === null && plateCost(p.shops[0], { ingredients: [{ id: 'potatoes', food: '', name: '', group: 'carb', grams: 400, cost: 'low' }] }) === 60);
  const S = (id: string, cents: Record<string, number>): ClientShop => ({ id, name: id, prices: Object.entries(cents).map(([x, c]) => ({ id: x, name: x, packG: 100, cents: c, byWeight: true, checked: p.today })) });
  const three = items.slice(0, 3);
  const cmp = compareShops([S('x', { potatoes: 10, butter: 10, eggs: 10, salt: 1 }), S('y', { potatoes: 9, butter: 9, eggs: 9 })], three);
  check('shops are compared on the same foods only, cheapest first', cmp!.same === 3 && cmp!.rows[0].shop.id === 'y' && compareShops([S('x', { potatoes: 1 }), S('y', { potatoes: 1 })], three) === null);
  // several brands of one food
  const more = (name: string, pack_g: number, price_cents: number) => db.shop_products.push({ shop_id: 'a', ingredient_id: 'butter', name, pack_g, price_cents, by_weight: false, checked_on: p.today });
  more('Big butter', 1000, 700); more('Small butter', 100, 170);
  p = (await open()).plan;
  const nameFor = (g: number) => productFor(p.shops[0], 'butter', g)!.name;
  check('the cheapest brand for the amount they need', nameFor(90) === 'Small butter' && nameFor(240) === 'butter pack' && nameFor(900) === 'Big butter', [nameFor(90), nameFor(240), nameFor(900)]);
  const all = brandsOf(p.shops, 'butter', 240)[0];
  check('every brand with what they’d pay, cheapest first', all.brands.map((b2) => `${b2.p.name} ${b2.pay}`).join() === 'butter pack 300,Small butter 510,Big butter 700' && all.brands[0].perKg === 1200, all.brands);
  await say({ action: 'brand', shop: 'a', ingredient: 'butter', name: 'Big butter' });
  p = (await open()).plan;
  check('their brand is kept, and the list uses it', nameFor(90) === 'Big butter' && basket(p.shops[0], [items[1]]).cents === 700);
  check('another client keeps their own', !(await open(1)).plan.shops[0].picked?.butter);
  check('brands without a price are refused', await refused(() => say({ action: 'brand', shop: 'a', ingredient: 'butter', name: 'Gold butter' })) && await refused(() => say({ action: 'brand', shop: 'b', ingredient: 'potatoes', name: 'potatoes pack' })));
  await say({ action: 'brand', shop: 'a', ingredient: 'butter', name: null });
  check('and can go back to the cheapest', productFor((await open()).plan.shops[0], 'butter', 90)!.name === 'Small butter');
  check('picking a shop that isn’t live is refused', await refused(() => say({ action: 'shop', shop: 'b' })) && !(await refused(() => say({ action: 'shop', shop: 'a' }))));

  // ── reading a shop's file ───────────────────────────────────────────────
  check('prices', ['€2.95', '2,95', '2.95 EUR', '3', '€ 4.5', 'free', '', '0'].map(parseCents).join() === '295,295,295,300,450,,,', ['€2.95', '2,95', '2.95 EUR', '3', '€ 4.5', 'free', '', '0'].map(parseCents));
  check('packs', JSON.stringify(['500g', '1.5 kg', '1,5kg', '6 x 125 g', '1L', 'per kg', 'bag'].map((x) => parsePack(x, null)?.packG ?? null)) === '[500,1500,1500,750,1000,1000,null]' && parsePack('12 eggs', 'eggs')!.packG === 600 && parsePack('1 l', 'olive_oil')!.packG === 920);
  check('quotes, semicolons and Excel cells', JSON.stringify(parseTable('a;b\n"x;1";2')) === '[["a","b"],["x;1","2"]]' && parseTable('a\tb\n1\t2')[1][1] === '2');
  const food = (n: string) => matchFood(n)?.foodId ?? null;
  const names: [string, string | null][] = [['Fresh Lampuki Fillet 400g', 'lampuki'], ['Barilla Wholewheat Pasta 500g', 'wholewheat_pasta'], ['Greek Yogurt 0%', 'greek_yoghurt_0'], ['Orange Juice 1L', null], ['Chicken Nuggets', null], ['Coconut Milk 400ml', 'coconut_milk'], ['Peanut Butter Crunchy', 'peanut_butter'], ['Broccoli', 'broccoli'], ['Cat food salmon', null], ['Toilet paper', null], ['Large Eggs x12', 'eggs'], ['Chopped tomatoes 400g', 'chopped_tomatoes']];
  check('product names find the right food or none', names.every(([n, f]) => food(n) === f), names.filter(([n, f]) => food(n) !== f).map(([n]) => `${n} → ${food(n)}`));
  check('a name that fits several foods is left for the coach', matchFood('Chicken 1kg')!.sure === false && matchFood('Large eggs')!.sure && matchFood('Tomatoes loose')!.foodId === 'tomatoes');
  const file = readPriceFile('Item description,Size,Retail price\nBroccoli,500g,1.90\nBroccoli big,1kg,2.50\nChicken 1kg,,6.00\nOlives,,1.00\nBin bags,20,2.00');
  check('every certain, complete brand is ticked', file.length === 5 && suggested(file).join() === '2,3', suggested(file));
  const sheet = priceSheet().split('\r\n');
  sheet[1] = 'chicken_breast,"x",Local chicken breast,per kg,"8,50"';
  const back = readPriceFile(sheet.join('\r\n'));
  check('our own sheet comes back exactly, empty lines ignored', back.length === 1 && back[0].foodId === 'chicken_breast' && back[0].cents === 850 && back[0].byWeight && back[0].sure, back);

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main();
