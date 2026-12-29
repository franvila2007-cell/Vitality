// Tests for tracking meals, eating out and training on Vitality plan pages:
// npx tsx scripts/tracking-test.ts
// Made-up clients in memory; nothing live is read or written, no AI is called.
import { createClient } from '@supabase/supabase-js';
import { eatingOut } from '../src/lib/clientPlan/eatingOut';
import { daySoFar, hadOf, pastDays, placesFor, toItems, usuals } from '../src/lib/clientPlan/log';
import { readMeal } from '../src/lib/clientPlan/readMeal';
import { felt, roadmap } from '../src/lib/clientPlan/progress';
import { activeLinkPath, activityWeek, offPlanWeek, openPlan, PlanSaveError, READS_A_DAY, savePlanAction, turnLinkOn } from '../src/lib/clientPlan/server';
import { newBests, liftProgress, toLifts, type Session } from '../src/lib/clientPlan/training';
import { maltaToday, mondayOf, plusDays } from '../src/lib/clientPlan/week';
import { kitchenIngredients, type FoodRules } from '../src/lib/mealPlan/intake';
import type { IngredientTag } from '../src/lib/mealPlan/ingredientTypes';
import { fitPortions, INGREDIENT_BY_ID, type RecipeItem } from '../src/lib/mealPlan/nutrition';
import type { Recipe } from '../src/lib/mealPlan/recipes';
import { calculateTargets, type MealTarget, type TargetsInput } from '../src/lib/mealPlan/targets';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

const INGREDIENT_TAGS = [...new Set([...INGREDIENT_BY_ID.values()].flatMap((i) => i.tags))];
let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : extra); };
const rules = (over: Partial<FoodRules> = {}): FoodRules => ({ excludedTags: [], excludedIngredientIds: [], excludedTerms: [], avoidDishStyles: [], preferredIngredientIds: [], exclusionNote: 'secret-note', unclear: [], ...over });
const body = (over: Partial<TargetsInput> = {}): TargetsInput => ({ sex: 'Male', age: 30, heightCm: 187, weightKg: 91.7, sessionsPerWeek: 4, mealsPerDay: 3, hasMedicalCondition: false, takesMedication: false, fatLossGoal: true, ...over });
const veg: RecipeItem[] = [{ ingredientId: 'butter', grams: 24, role: 'fixed' }, { ingredientId: 'courgette', grams: 150, role: 'fixed' }];
const dish = (m: MealTarget, protein: string): Recipe => ({ slot: m.slot, name: `${m.label} ${protein}`, method: 'Cook through. Serve.', photoQuery: 'x', mainProteinId: protein, mainCarbId: 'potatoes', fit: fitPortions([{ ingredientId: protein, grams: 250, role: 'protein' }, { ingredientId: 'potatoes', grams: 300, role: 'carb' }, ...veg], m) });
const state = (b: TargetsInput, r = rules()) => {
  const targets = calculateTargets(b);
  const recipes = targets.meals.flatMap((m) => ['chicken_breast', 'salmon', 'turkey_mince', 'sirloin_steak'].map((p) => dish(m, p)));
  return { intake: { firstName: 'Alex', fullName: 'Alex Secretsurname', targets: b, rules: r, cookingTime: '', mealStyle: '', flags: [], personal: { brief: [], dishes: [], usualTraining: null } }, targets, recipes, photos: Object.fromEntries(recipes.map((x) => [x.name, { url: `https://x.test/${x.name.replaceAll(' ', '-')}.jpg`, source: 'pixabay', sourceId: '1', pageUrl: '', photographer: null }])) };
};

async function main() {
  // ── eating out keeps to the food rules ────────────────────────────────────
  const all = eatingOut(rules());
  const names = (r: FoodRules) => eatingOut(r).flatMap((p) => p.orders.map((o) => o.name)).join('|');
  check('every order is built from real foods and has believable numbers', all.length === 9 && all.reduce((n, p) => n + p.orders.length, 0) === 36 && all.every((p) => p.orders.every((o) => o.kcal >= 350 && o.kcal <= 1000 && o.protein >= 20)), all.map((p) => [p.key, p.orders.length]));
  check('order keys are never used twice', new Set(all.flatMap((p) => p.orders.map((o) => o.key))).size === all.reduce((n, p) => n + p.orders.length, 0));
  const meats = ['meat', 'poultry', 'pork', 'beef', 'lamb', 'fish', 'shellfish', 'mollusc', 'seafood', 'red_meat', 'game'].filter((t) => (INGREDIENT_TAGS as string[]).includes(t)) as IngredientTag[];
  const vegetarian = names(rules({ excludedTags: meats }));
  check('a vegetarian is never told to order meat or fish', vegetarian.length > 0 && !/chicken|steak|beef|lamb|rabbit|prawn|salmon|tuna|bass|swordfish|octopus|lampuki|tikka|cheeseburger/i.test(vegetarian), vegetarian);
  for (const tag of INGREDIENT_TAGS) {
    const r = rules({ excludedTags: [tag] });
    const may = new Set(kitchenIngredients(r).map((i) => i.id));
    if (eatingOut(r).some((p) => p.orders.some((o) => !all.flatMap((x) => x.orders).some((x) => x.key === o.key))) || !may.size) check(`rules hold for ${tag}`, false);
  }
  check('no fish means no fish restaurant; no soy or sesame means no Asian place', !eatingOut(rules({ excludedTags: ['fish'] })).some((p) => p.key === 'fish') && !eatingOut(rules({ excludedTags: ['soy'] })).some((p) => p.key === 'asian'));
  check('a food they can’t have by name goes too, also in the tip', !/potato/i.test(names(rules({ excludedIngredientIds: ['potatoes'] })).replace(/x/g, '')) && !eatingOut(rules({ excludedTerms: ['tuna'] })).some((p) => p.orders.some((o) => /tuna/i.test(o.name + o.ask))), names(rules({ excludedIngredientIds: ['potatoes'] })));
  check('a style they don’t like isn’t shown', !eatingOut(rules({ avoidDishStyles: ['curry'] })).some((p) => p.key === 'indian'));

  // ── adding up ─────────────────────────────────────────────────────────────
  const a = { label: 'Chicken', kcal: 300, protein: 50, carbs: 0, fat: 8 }, guess = { label: 'Pie', kcal: 500, protein: null, carbs: null, fat: null };
  check('unknown protein stays unknown, never zero or guessed', hadOf([guess]).protein === null && hadOf([a, guess]).protein === 50 && hadOf([a, guess]).kcal === 800);
  check('odd foods are refused', [[{ label: '', kcal: 1 }], [{ label: 'x', kcal: -1 }], [{ label: 'x', kcal: 9999 }], [{ label: 'x', kcal: '5' }], 'x', Array(21).fill(a)].every((x) => toItems(x) === null) && toItems([{ label: ' a  b ', kcal: 1.4, protein: 'x' }])![0].label === 'a b' && toItems([{ label: 'a', kcal: 1, protein: 'x' }])![0].protein === null);

  // ── training ──────────────────────────────────────────────────────────────
  const lift = (kg: number | null, name = 'Squat') => ({ name, kg, reps: 8, sets: 3 });
  const s = (day: string, ...lifts: ReturnType<typeof lift>[]): Session => ({ day, kind: 'weights', minutes: null, lifts: toLifts(lifts)!, title: null, km: null, effort: null, note: null });
  check('a best is only a best after a first time', !newBests([], s('2026-12-02', lift(60))).length && newBests([s('2026-12-01', lift(60))], s('2026-12-02', lift(62.5, 'squat'))).length === 1 && !newBests([s('2026-12-01', lift(60))], s('2026-12-02', lift(60))).length);
  check('lifts go from first to best', (([l]) => l.first.kg === 60 && l.best.kg === 65 && l.times === 3 && l.days.map((x) => x.top.kg).join() === '60,65,62')(liftProgress([s('2026-12-08', lift(65)), s('2026-12-01', lift(60)), s('2026-12-15', lift(62))])));
  check('odd lifts are refused, bodyweight is fine', toLifts([lift(null)]) !== null && [lift(0), lift(900), { ...lift(5), reps: 0 }, { ...lift(5), sets: 1.5 }, { ...lift(5), name: ' ' }, { ...lift(5), reps: NaN }].every((l) => toLifts([l]) === null));

  // ── the page ──────────────────────────────────────────────────────────────
  const db: FakeDb = {
    meal_plan_links: [], meal_plan_client_meals: [], meal_plan_kitchen_runs: [], meal_plan_shopping: [], meal_plan_progress: [], meal_plan_training: [], shops: [], shop_products: [], shop_branches: [], food_costs: [], foods_global: [{ name: 'fries', type: 'per100g', data: { cal: 312, prot: 3.4, carb: 41, fat: 15, defaultGrams: 115 } }, { name: 'pizza slice', type: 'perUnit', data: { cal: 285, prot: 12, carb: 36, fat: 10, label: 'slice of pizza', avgGrams: 107 } }, { name: 'pizza', type: 'dish', data: { cal: 2280, prot: 96, carb: 288, fat: 80, avgGrams: 850 } }], food_synonyms: [],
    meal_plan_requests: [{ id: 'r1', source: 'vitality', answers: {} }, { id: 'r2', source: 'vitality', answers: {} }],
    meal_plans: [{ id: 'p1', request_id: 'r1', version: 1, status: 'ready', approved_at: 'x', state: state(body()) }, { id: 'p2', request_id: 'r2', version: 1, status: 'ready', approved_at: 'x', state: state(body({ age: 16 }), rules({ excludedTags: ['fish'] })) }],
  };
  const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
  await turnLinkOn(admin, 'r1'); await turnLinkOn(admin, 'r2');
  const tokens = await Promise.all(['r1', 'r2'].map(async (r) => (await activeLinkPath(admin, r))!.replace('/plan/', '')));
  const open = async (n = 0) => (await openPlan(admin, tokens[n]))!;
  const say = async (b: unknown, n = 0) => savePlanAction(admin, await open(n), b);
  const refused = async (b: unknown, n = 0) => { try { await say(b, n); return false; } catch (e) { return e instanceof PlanSaveError; } };
  const today = maltaToday();
  const day = async (d = today) => { const { plan } = await open(); return { plan, d: plan.days.find((x) => x.date === d)! }; };

  let { plan, d } = await day();
  const breakfast = plan.recipes.find((r) => r.key === d.meals[0].choice)!;
  await say({ action: 'eat', day: today, slot: 'breakfast', eaten: true });
  await say({ action: 'had', day: today, slot: 'lunch', items: [a, guess] });
  await say({ action: 'had', day: today, slot: 'extra', items: [{ label: 'Coffee', kcal: 40, protein: 2, carbs: 3, fat: 2 }] });
  ({ plan, d } = await day());
  let so = daySoFar(plan, d);
  check('the day adds up: plan meal, tracked meal and a snack', so.kcal === breakfast.kcal + 840 && so.protein === breakfast.protein + 52 && so.rough && so.gaps && so.meals.length === 3, so);
  check('a tracked meal is something else, with its foods', d.meals[1].other?.size === 'tracked' && !d.meals[1].eaten && d.meals[1].had?.items?.length === 2);
  check('snacks never count as a meal', plan.progress.meals === 2);
  check('foods come back to add again', usuals(plan).map((x) => x.label).sort().join() === 'Chicken,Coffee,Pie');
  check('the coach sees what it was', (await offPlanWeek(admin, ['r1']))[0].meals[0].note === 'Chicken, Pie');
  await say({ action: 'other', day: today, slot: 'lunch', size: 'bigger' });
  check('changing to a quick size drops the foods', (await day()).d.meals[1].had === null && db.meal_plan_client_meals.find((r) => r.slot === 'lunch')!.had === null);
  await say({ action: 'other', day: today, slot: 'lunch', size: 'skipped' });
  so = daySoFar(plan, (await day()).d);
  check('a skipped meal is worth nothing', so.kcal === breakfast.kcal + 40);
  await say({ action: 'had', day: today, slot: 'extra', items: [] });
  check('snacks can be cleared', (await day()).d.extra === null);
  check('empty meals, other days and made-up meals are refused', await refused({ action: 'had', day: today, slot: 'lunch', items: [] }) && await refused({ action: 'had', day: plusDays(today, 1), slot: 'extra', items: [a] }) && await refused({ action: 'had', day: plusDays(today, -2), slot: 'lunch', items: [a] }) && await refused({ action: 'had', day: today, slot: 'supper', items: [a] }) && await refused({ action: 'eat', day: today, slot: 'extra', eaten: true }) && await refused({ action: 'other', day: today, slot: 'lunch', size: 'tracked' }));

  // eating out
  const best = placesFor(plan, 'dinner')[0].orders[0];
  await say({ action: 'order', day: today, slot: 'dinner', order: best.key });
  await say({ action: 'eat', day: today, slot: 'dinner', eaten: true });
  ({ plan, d } = await day());
  check('an order becomes the meal, with its numbers', d.meals[2].choice === 'out' && d.meals[2].order === best.key && d.meals[2].had?.kcal === best.kcal && d.meals[2].had.protein === best.protein);
  await say({ action: 'had', day: today, slot: 'dinner', items: [guess] });
  d = (await day()).d;
  check('something other than the order still counts as the planned meal out', d.meals[2].eaten && !d.meals[2].other && d.meals[2].had?.name === 'Pie');
  await say({ action: 'eat', day: today, slot: 'dinner', eaten: false });
  await say({ action: 'swap', day: today, slot: 'dinner', choice: plan.recipes.find((r) => r.slot === 'dinner')!.key });
  check('spinning back to a dish forgets the order', (await day()).d.meals[2].order === null);
  check('breakfast out only has breakfast', placesFor(plan, 'breakfast').length === 1 && placesFor(plan, 'breakfast')[0].orders.every((o) => o.key !== 'ca-chicken'));
  const aside = plan.slots.find((x) => x.slot === 'dinner')!.kcal;
  check('the nearest order is first', placesFor(plan, 'dinner').every((p) => p.orders.every((o) => Math.abs(p.orders[0].kcal - aside) <= Math.abs(o.kcal - aside))));
  check('another client’s dish is refused', !(await open(1)).plan.out.some((p) => p.key === 'fish') && await refused({ action: 'order', day: today, slot: 'dinner', order: 'fish-bass' }, 1) && await refused({ action: 'order', day: today, slot: 'dinner', order: 'toString' }));

  // the past keeps its numbers
  const old = plusDays(mondayOf(today), -3);
  const link = db.meal_plan_links.find((l) => l.request_id === 'r1')!.id;
  const row = (o: object) => ({ link_id: link, choice: null, choice_plan_id: null, eaten: false, other: null, other_note: null, other_kcal: null, had: null, out_order: null, ...o });
  db.meal_plan_client_meals.push(row({ day: old, slot: 'dinner', eaten: true, had: { name: 'Old dish', kcal: 777, protein: 40, carbs: 1, fat: 1 } }), row({ day: old, slot: 'breakfast', eaten: true }), row({ day: old, slot: 'lunch', other: 'bigger', other_kcal: 900 }));
  ({ plan } = await day());
  const h = pastDays(plan).find((x) => x.day === old)!;
  check('earlier weeks: saved numbers, meals in order, and older ticks still count', h.meals.map((m) => m.slot).join() === 'breakfast,lunch,dinner' && h.meals[2].kcal === 777 && h.meals[0].kcal === plan.slots[0].kcal && h.meals[1].kcal === 900, h);

  // training and weight
  await say({ action: 'trained', day: today, kind: 'weights', minutes: 45, lifts: [lift(60)] });
  await say({ action: 'trained', day: today, kind: 'weights', minutes: 50, lifts: [lift(62.5)] });
  await say({ action: 'trained', day: today, kind: 'walk', minutes: null, lifts: [lift(1)] });
  plan = (await open()).plan;
  check('one row per kind a day, the last one counts; a walk has no lifts', plan.sessions.length === 2 && plan.sessions.find((x) => x.kind === 'weights')!.lifts[0].sets[0].kg === 62.5 && !plan.sessions.find((x) => x.kind === 'walk')!.lifts.length, plan.sessions);
  check('odd training is refused', await refused({ action: 'trained', day: today, kind: 'constructor', minutes: 5, lifts: [] }) && await refused({ action: 'trained', day: today, kind: 'cardio', minutes: 0, lifts: [] }) && await refused({ action: 'trained', day: plusDays(today, 1), kind: 'cardio', minutes: 5, lifts: [] }) && await refused({ action: 'trained', day: today, kind: 'weights', minutes: 5, lifts: [lift(-1)] }));
  await say({ action: 'untrained', day: today, kind: 'walk' });
  check('a session can be deleted', (await open()).plan.sessions.length === 1);
  await say({ action: 'checkin', kg: null, hunger: 'right', energy: 'ok' });
  await say({ action: 'weigh', kg: '91,5' });
  plan = (await open()).plan;
  check('a weight keeps the check-in', plan.progress.checkins.length === 1 && plan.progress.checkins[0].kg === 91.5 && plan.progress.checkins[0].hunger === 'right' && felt(plan.progress.checkins[0]));
  await say({ action: 'checkin', kg: null, hunger: 'full', energy: null });
  check('a check-in never wipes a weight', (await open()).plan.progress.checkins[0].kg === 91.5);
  check('weighing alone isn’t a check-in', roadmap({ checkins: [{ day: today, kg: 80, hunger: null, energy: null }], meals: 0, charged: 0, fullDays: 0 })[2].done === false);
  check('odd weights are refused, and any weight for under 18s', await refused({ action: 'weigh', kg: '9' }) && await refused({ action: 'weigh', kg: null }) && await refused({ action: 'weigh', kg: 45 }) && await refused({ action: 'weigh', kg: 60 }, 1));
  const coach = await activityWeek(admin, ['r1', 'r2']);
  check('the coach sees training', coach.length === 1 && coach[0].sessions.length === 1 && coach[0].sessions[0].lifts[0].sets[0].kg === 62.5, coach);
  check('nothing private on the page', !/91\.7|187|Secret|secret/.test(JSON.stringify(plan)));

  // ── reading typed food ────────────────────────────────────────────────────
  process.env.ANTHROPIC_API_KEY = 'made-up';
  let asked = '';
  const ask = async (text: string) => { asked = text; return [{ label: 'Chips', db: 'fries', grams: 150, cal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 }, { label: 'Octopus salad', db: null, grams: 300, cal: 320, protein_g: 30, carbs_g: 10, fat_g: 12 }]; };
  const free = await readMeal(admin, '2 pastizzi', { mayAsk: async () => { throw new Error('asked'); }, ask });
  check('foods we know never cost an AI call', free.items.length === 1 && free.items[0].kcal === 340 && !free.missing.length, free);
  const pizza = async (text: string) => { const r = await readMeal(admin, text, { mayAsk: async () => false, ask }); return r.items.reduce((n, x) => n + x.kcal, 0); };
  const sizes: [string, number][] = [['a pizza', 834], ['half a margherita pizza', 417], ['a margherita', 834], ['2 pizzas', 1668], ['a small pizza', 834], ['a regular pepperoni pizza', 834], ['a mini pizza', 570], ['a medium pizza', 1710], ['a large pizza', 2280], ['half a large margherita pizza', 1140], ['a takeaway pizza', 2280], ['a medium takeaway pizza', 1710], ['a small takeaway pizza', 834], ['2 slices of pizza', 570], ['pizza', 855]];
  for (const [text, kcal] of sizes) { const got = await pizza(text); check(`"${text}" is ${kcal} kcal`, got === kcal, got); }
  const both = await readMeal(admin, 'large fries and a pizza', { mayAsk: async () => false, ask });
  check('a large side doesn’t make the pizza large', both.items.some((x) => x.kcal === 834), both);
  const mixed = await readMeal(admin, 'chicken wrap and octopus salad', { mayAsk: async () => true, ask });
  const guessed = mixed.items.find((x) => x.label === 'Octopus salad')!, known = mixed.items.find((x) => x.label === 'Chips');
  check('only the unknown part is sent', asked === 'octopus salad', asked);
  check('a guess is calories only; protein, carbs and fat are never guessed', guessed.kcal === 320 && guessed.protein === null && guessed.carbs === null && guessed.fat === null);
  check('a food on the list gets the list’s own numbers', known?.kcal === 468 && known.protein === 5, known);
  const none = await readMeal(admin, 'octopus salad', { mayAsk: async () => false, ask });
  check('with no reads left it says so instead of guessing', !none.items.length && none.missing.join() === 'octopus salad', none);
  delete process.env.ANTHROPIC_API_KEY;
  db.meal_plan_links[0].reads = { day: today, n: READS_A_DAY };
  check('typed food: too short or long is refused', await refused({ action: 'read_meal', text: 'x' }) && await refused({ action: 'read_meal', text: 'x'.repeat(201) }) && await refused({ action: 'read_meal', text: 5 }));
  const viaPage = (await say({ action: 'read_meal', text: '2 pastizzi and a glass of red wine' })) as { read: { items: unknown[] } };
  check('the page gets its foods back', viaPage.read.items.length === 2);

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('threw:', e instanceof Error ? e.stack : JSON.stringify(e)); process.exit(1); });
