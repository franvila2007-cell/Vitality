// Tests for workouts set by set, prices they paid, ratings, water, new recipes
// for a day and guided meal prep: npx tsx scripts/plan-extras-test.ts
// Made-up clients in memory; nothing live is read or written, no AI is called.
import { createClient } from '@supabase/supabase-js';
import { EXERCISES, READY_SESSIONS, exercise, isTimed } from '../src/lib/clientPlan/exercises';
import { boxLabels, getOut, keepsDays, prepFor, prepJobs } from '../src/lib/clientPlan/prep';
import { openPlan, activeLinkPath, activityWeek, offPlanWeek, PlanSaveError, savePlanAction, turnLinkOn } from '../src/lib/clientPlan/server';
import { lastPaid, lastTime, parseEuro, spentBefore, spentIn } from '../src/lib/clientPlan/spend';
import { kgMoved, lastLift, liftText, newBests, toDetails, toLifts, toRoutines, weekCounts, type Session } from '../src/lib/clientPlan/training';
import { maltaToday, mondayOf, plusDays } from '../src/lib/clientPlan/week';
import { kitchenPrompt } from '../src/lib/mealPlan/kitchen';
import { fitPortions, type RecipeItem } from '../src/lib/mealPlan/nutrition';
import type { Recipe } from '../src/lib/mealPlan/recipes';
import { calculateTargets, type MealTarget, type TargetsInput } from '../src/lib/mealPlan/targets';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : JSON.stringify(extra)); };
const body: TargetsInput = { sex: 'Male', age: 30, heightCm: 187, weightKg: 91.7, sessionsPerWeek: 4, mealsPerDay: 3, hasMedicalCondition: false, takesMedication: false, fatLossGoal: true };
const veg: RecipeItem[] = [{ ingredientId: 'butter', grams: 24, role: 'fixed' }, { ingredientId: 'courgette', grams: 150, role: 'fixed' }];
const dish = (m: MealTarget, protein: string, tag = ''): Recipe => ({ slot: m.slot, name: `${m.label} ${protein}${tag}`, method: 'Heat the oven. Roast for 30 minutes. Serve.', photoQuery: 'x', mainProteinId: protein, mainCarbId: 'potatoes', fit: fitPortions([{ ingredientId: protein, grams: 250, role: 'protein' }, { ingredientId: 'potatoes', grams: 300, role: 'carb' }, ...(tag ? [veg[0], { ingredientId: 'spinach', grams: 100, role: 'fixed' as const }] : veg)], m) });
const targets = calculateTargets(body);
const recipes = targets.meals.flatMap((m) => ['chicken_breast', 'salmon', 'turkey_mince', 'sirloin_steak'].map((p) => dish(m, p)));
const state = { intake: { firstName: 'Alex', fullName: 'Alex Secretsurname', targets: body, rules: { excludedTags: [], excludedIngredientIds: [], excludedTerms: [], avoidDishStyles: [], preferredIngredientIds: [], exclusionNote: 'secret-note', unclear: [] }, cookingTime: '', mealStyle: '', flags: [], personal: { brief: [], dishes: [], usualTraining: null } }, targets, recipes, photos: {} };

async function main() {
  // ── sets ──────────────────────────────────────────────────────────────────
  const old = toLifts([{ name: 'Squat', kg: 60, reps: 8, sets: 3 }])!;
  check('workouts saved before are still read', old[0].sets.length === 3 && old[0].sets[2].kg === 60 && liftText(old[0]) === '3 × 60 kg × 8', old);
  check('every set keeps its own numbers', liftText(toLifts([{ name: 'Row', sets: [{ kg: 40, reps: 10 }, { kg: 42.5, reps: 8 }] }])![0]) === '40 kg × 10, 42.5 kg × 8');
  check('odd sets are refused', [{ kg: 0, reps: 5 }, { kg: 501, reps: 5 }, { kg: 5, reps: 0 }, { kg: 5, reps: 1.5 }, { kg: '5', reps: 5 }, { kg: undefined, reps: 5 }, null].every((s) => toLifts([{ name: 'x', sets: [s] }]) === null) && toLifts([{ name: 'x', sets: [] }]) === null && toLifts([{ name: 'x', sets: Array(21).fill({ kg: 1, reps: 1 }) }]) === null && toLifts([{ name: 'x', sets: 99, reps: 1, kg: 1 }]) === null);
  const s = (day: string, name: string, ...sets: [number | null, number][]): Session => ({ day, kind: 'weights', minutes: null, title: null, km: null, effort: null, note: null, lifts: [{ name, sets: sets.map(([kg, reps]) => ({ kg, reps })) }] });
  const a = s('2026-12-01', 'Squat', [60, 8], [60, 7]);
  check('more reps at the same weight is a best', newBests([a], s('2026-12-03', 'squat', [60, 9])).length === 1);
  check('lighter with more reps is not', !newBests([a], s('2026-12-03', 'Squat', [50, 20])).length);
  check('a best only looks back', !newBests([s('2026-12-09', 'Squat', [50, 5])], s('2026-12-03', 'Squat', [60, 9])).length);
  check('last time is the one before that day', lastLift([a, s('2026-12-05', 'Squat', [70, 5])], 'Squat', '2026-12-05')?.day === '2026-12-01');
  check('seconds never count as kilos lifted', kgMoved([...s('x', 'Plank', [10, 60]).lifts, ...a.lifts]) === 900 && isTimed('plank'));
  check('details: odd ones refused, empty fine', toDetails({ km: 999 }) === null && toDetails({ effort: 'toString' }) === null && toDetails(undefined)?.km === null && toDetails({ note: ' a  b ' })?.note === 'a b');
  check('own workouts: same name twice, no name or no exercises refused', [[{ name: 'A', lifts: ['x'] }, { name: 'a', lifts: ['y'] }], [{ name: '', lifts: ['x'] }], [{ name: 'A', lifts: [] }], Array.from({ length: 13 }, (_, i) => ({ name: `${i}`, lifts: ['x'] }))].every((v) => toRoutines(v) === null));
  const names = EXERCISES.flatMap((g) => g.list.map((e) => e.name));
  check('ready-made sessions only use exercises on the list, and none is there twice', READY_SESSIONS.every((r) => r.lifts.every((l) => exercise(l))) && new Set(names).size === names.length);
  check('weeks are counted, this one last', weekCounts([a, s(maltaToday(), 'Squat', [1, 1])], maltaToday()).at(-1)!.n === 1);

  // ── money ─────────────────────────────────────────────────────────────────
  check('prices are read', parseEuro('3.50') === 350 && parseEuro(' €3,5 ') === 350 && parseEuro('12') === 1200 && ['', '0', '-1', '3.505', 'abc', '1e3'].every((x) => parseEuro(x) === null));
  const paid = { '2026-12-14|chicken_breast': 700, '2026-12-14|salmon': 900, '2026-12-21|receipt': 5000, '2026-12-21|salmon': 800 };
  check('a receipt is the total, else the priced foods', spentIn(paid, '2026-12-21')?.cents === 5000 && spentIn(paid, '2026-12-14')?.cents === 1600 && spentIn(paid, '2026-12-07') === null);
  check('last time only uses what they typed', lastPaid(paid, '2026-12-28', 'salmon')?.cents === 800 && JSON.stringify(lastTime(paid, '2026-12-28', ['salmon', 'chicken_breast', 'eggs'])) === '{"cents":1500,"foods":2}' && spentBefore(paid, '2026-12-28').length === 2);

  // ── the page ──────────────────────────────────────────────────────────────
  const db: FakeDb = {
    meal_plan_links: [], meal_plan_client_meals: [], meal_plan_kitchen_runs: [], meal_plan_shopping: [], meal_plan_progress: [], meal_plan_training: [], shops: [], shop_products: [], shop_branches: [], food_costs: [], foods_global: [], food_synonyms: [],
    meal_plan_requests: [{ id: 'r1', source: 'vitality', answers: {} }], meal_plans: [{ id: 'p1', request_id: 'r1', version: 1, status: 'ready', approved_at: 'x', state }],
  };
  const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
  await turnLinkOn(admin, 'r1');
  const token = (await activeLinkPath(admin, 'r1'))!.replace('/plan/', '');
  const open = async () => (await openPlan(admin, token))!;
  const say = async (b: unknown) => savePlanAction(admin, await open(), b);
  const refused = async (b: unknown) => { try { await say(b); return false; } catch (e) { if (!(e instanceof PlanSaveError)) throw e; return true; } };
  const today = maltaToday(), week = mondayOf(today);
  let { plan } = await open();

  const lifts = [{ name: 'Squat', sets: [{ kg: 60, reps: 8 }, { kg: 65, reps: 6 }] }];
  const more = { title: 'Leg day', km: null, effort: 'hard', note: 'Felt strong' };
  await say({ action: 'trained', day: today, kind: 'weights', minutes: 50, lifts, ...more });
  await say({ action: 'trained', day: plusDays(today, -60), kind: 'walk', minutes: 30, lifts: [], km: 4.2 });
  await say({ action: 'trained', day: plusDays(today, -1), kind: 'weights', minutes: null, lifts: [{ name: 'Row', kg: 40, reps: 10, sets: 3 }] });
  plan = (await open()).plan;
  check('a session keeps its sets, name, effort and note', JSON.stringify(plan.sessions.at(-1)) === JSON.stringify({ day: today, kind: 'weights', minutes: 50, lifts, ...more }), plan.sessions.at(-1));
  check('past days can be logged, a page from before the update still saves', plan.sessions.length === 3 && plan.sessions[0].km === 4.2 && plan.sessions[1].lifts[0].sets.length === 3);
  check('too old, tomorrow and odd details are refused', await refused({ action: 'trained', day: plusDays(today, -61), kind: 'walk', minutes: 5, lifts: [] }) && await refused({ action: 'trained', day: plusDays(today, 1), kind: 'walk', minutes: 5, lifts: [] }) && await refused({ action: 'trained', day: today, kind: 'walk', minutes: 5, lifts: [], km: -1 }));
  check('meals still only for yesterday and today', await refused({ action: 'eat', day: plusDays(today, -2), slot: 'dinner', eaten: true }));
  await say({ action: 'untrained', day: plusDays(today, -60), kind: 'walk' });
  check('an old session can be deleted', (await open()).plan.sessions.length === 2);
  check('the coach sees the details', (await activityWeek(admin, ['r1']))[0].sessions.some((x) => x.title === 'Leg day' && x.note === 'Felt strong'));
  await say({ action: 'routines', routines: [{ name: 'Mine', lifts: ['Squat', 'Row'] }] });
  check('own workouts are saved, odd ones refused', (await open()).plan.routines[0].lifts.length === 2 && await refused({ action: 'routines', routines: 'x' }));

  // water
  await say({ action: 'water', day: today, glasses: 3 });
  plan = (await open()).plan;
  check('water is saved and is never a meal', plan.days.find((d) => d.date === today)!.water === 3 && plan.days.find((d) => d.date === today)!.extra === null && plan.progress.meals === 0 && !plan.history.length && !(await offPlanWeek(admin, ['r1'])).length, plan.history);
  await say({ action: 'had', day: today, slot: 'extra', items: [{ label: 'Coffee', kcal: 40, protein: null, carbs: null, fat: null }] });
  await say({ action: 'water', day: today, glasses: 4 });
  const d = (await open()).plan.days.find((x) => x.date === today)!;
  check('water and snacks never wipe each other', d.water === 4 && d.extra?.kcal === 40);
  check('odd water is refused', await refused({ action: 'water', day: today, glasses: -1 }) && await refused({ action: 'water', day: today, glasses: 31 }) && await refused({ action: 'water', day: today, glasses: 1.5 }));

  // paid
  await say({ action: 'paid', week, ingredient: 'salmon', cents: 899 });
  await say({ action: 'paid', week, ingredient: 'receipt', cents: 4210 });
  plan = (await open()).plan;
  check('paid for means bought, a receipt is no food', plan.paid[`${week}|salmon`] === 899 && plan.bought.join() === `${week}|salmon` && spentIn(plan.paid, week)?.cents === 4210, plan.bought);
  await say({ action: 'bought', week, ingredient: 'salmon', bought: false });
  await say({ action: 'paid', week, ingredient: 'salmon', cents: null });
  await say({ action: 'paid', week, ingredient: 'eggs', cents: null });
  plan = (await open()).plan;
  check('taking a price off leaves the tick alone', !plan.bought.length && plan.paid[`${week}|salmon`] === undefined, plan.bought);
  check('odd prices are refused', await refused({ action: 'paid', week, ingredient: 'salmon', cents: 0 }) && await refused({ action: 'paid', week, ingredient: 'salmon', cents: 1.5 }) && await refused({ action: 'paid', week, ingredient: 'gold', cents: 5 }) && await refused({ action: 'paid', week: plusDays(week, -7), ingredient: 'salmon', cents: 5 }));

  // ratings
  const todays = plan.days.find((x) => x.date === today)!.meals[2].choice;
  const before = plan.days.map((x) => [x.date, x.meals[2].choice] as const);
  await say({ action: 'rate', recipe: todays, rating: 'no' });
  plan = (await open()).plan;
  check('a dish that isn’t for them leaves the days ahead, never the past', plan.days.filter((x) => x.date >= today).every((x) => x.meals[2].choice !== todays) && before.filter(([day]) => day < today).every(([day, c]) => plan.days.find((x) => x.date === day)!.meals[2].choice === c));
  await say({ action: 'swap', day: today, slot: 'dinner', choice: todays });
  check('they can still choose it themselves', (await open()).plan.days.find((x) => x.date === today)!.meals[2].choice === todays);
  for (const r of plan.recipes.filter((x) => x.slot === 'dinner')) await say({ action: 'rate', recipe: r.key, rating: 'no' });
  check('with every dish off there is still dinner', (await open()).plan.days.every((x) => x.meals[2].choice));
  for (const r of plan.recipes.filter((x) => x.slot === 'dinner')) await say({ action: 'rate', recipe: r.key, rating: null });
  check('taken back, all is as it was', JSON.stringify((await open()).plan.days.filter((x) => x.date !== today).map((x) => [x.date, x.meals[2].choice])) === JSON.stringify(before.filter(([day]) => day !== today)));
  check('odd ratings are refused', await refused({ action: 'rate', recipe: 'nope', rating: 'love' }) && await refused({ action: 'rate', recipe: todays, rating: 'constructor' }));

  // kitchen dishes and favourites
  const link = db.meal_plan_links[0].id;
  const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const run = (id: string, days: number, tag: string) => ({ id, link_id: link, plan_id: 'p1', slot: 'dinner', status: 'done', recipes: ['chicken_breast', 'turkey_mince'].map((p) => dish(targets.meals[2], p, tag)), photos: {}, usage: [], asked: {}, created_at: ago(days) });
  db.meal_plan_kitchen_runs.push(run('k1', 20, ' one'));
  const loved = (await open()).plan.recipes.find((r) => r.name.endsWith('chicken_breast one'))!;
  await say({ action: 'rate', recipe: loved.key, rating: 'love' });
  db.meal_plan_kitchen_runs[0].created_at = ago(90);
  plan = (await open()).plan;
  check('a loved dish stays for good, the rest of its run goes', plan.recipes.filter((r) => r.name.endsWith(' one')).map((r) => r.name).join() === loved.name, plan.recipes.map((r) => r.name));
  check('an old favourite isn’t a fresh option', !plan.recipes.find((r) => r.key === loved.key)!.kitchen!.latest);
  const ask = (o: object) => kitchenPrompt({ intake: state.intake, meal: targets.meals[2], have: ['chicken_breast'], love: [], avoid: [], cooking: 'medium', ...o } as never).prompt;
  let prompt = ''; try { prompt = String(ask({ loved: ['Dish A'], disliked: ['Dish B'] })); } catch (e) { prompt = `threw ${e}`; }
  check('the recipe writer is told what they love and don’t', /love[^\n]*Dish A/.test(prompt) && /weren't for them[^\n]*Dish B/.test(prompt), prompt.slice(0, 400));

  // a few meals at once
  db.meal_plan_links[0].kitchen = { have: ['chicken', 'rice', 'eggs', 'potatoes', 'salmon', 'courgette', 'tomatoes', 'onions'], love: [], updated: today };
  let started = 0; try { await say({ action: 'cook_from_kitchen', slot: ['lunch', 'dinner', 'supper'] }); started = db.meal_plan_kitchen_runs.filter((r) => r.status === 'making').length; } catch (e) { started = -1; console.log(String(e)); }
  check('new recipes for the day: only the meals asked for', started === 2 && db.meal_plan_kitchen_runs.filter((r) => r.status === 'making').map((r) => r.slot).sort().join() === 'dinner,lunch', started);
  check('no meals is refused', await refused({ action: 'cook_from_kitchen', slot: [] }) && await refused({ action: 'cook_from_kitchen', slot: ['supper'] }));

  // ── prep ──────────────────────────────────────────────────────────────────
  plan = (await open()).plan;
  for (const span of [1, 2] as const) {
    const prep = prepFor(plan, span), jobs = prepJobs(prep, 2);
    const steps = jobs.filter((j) => j.kind === 'step');
    check(`prep for ${span}: every step of every dish once, in order`, steps.length === prep.ahead.reduce((n, x) => n + x.recipe.steps.length, 0) && prep.ahead.every((x) => steps.filter((j) => j.recipe.key === x.recipe.key).map((j) => j.step).join() === x.recipe.steps.map((_, i) => i).join()));
    check(`prep for ${span}: everything is chopped once`, jobs.filter((j) => j.kind === 'chop').length === prep.chop.length);
    check(`prep for ${span}: nothing later than ${span} days, eat-by never past 48 hours`, prep.ahead.every((x) => x.meals.every((m) => m.day <= plusDays(today, span))) && boxLabels(plan, prep).every((b) => b.eatBy <= plusDays(today, 2) && b.eatBy >= b.day));
    const one = getOut(prep, 1), two = getOut(prep, 2);
    check(`prep for ${span}: amounts double for two people`, one.every((x, i) => x.grams === null ? two[i].grams === null : Math.abs(two[i].grams! - x.grams * 2) < 0.01));
  }
  const r0 = plan.recipes[0];
  const cook = (name: string, minutes: number | null, text: string) => ({ recipe: { ...r0, key: name, name, steps: [{ text, minutes }, { text: 'Serve.', minutes: null }] }, meals: [{ day: today, slot: 'dinner' as const, recipe: r0 }] });
  const order = prepJobs({ ahead: [cook('Quick', 5, 'Fry for 5 minutes.'), cook('Slow', 40, 'Roast for 40 minutes.')], chop: [{ id: 'carrots', name: 'Carrots', grams: 100, meals: [] }], fresh: [], twice: [] });
  check('the longest cooking goes first, and chopping happens while it cooks', order.map((j) => (j.kind === 'step' ? `${j.recipe.name}${j.step}` : j.kind === 'chop' ? `chop${j.meanwhile}` : j.kind)).join() === 'out,Slow0,choptrue,Slow1,Quick0,Quick1,box', order.map((j) => j.kind));
  check('some dish here can be prepared', plan.recipes.some((r) => keepsDays(r) > 0));
  check('nothing private on the page', !/91\.7|187|Secret|secret/.test(JSON.stringify(plan)));

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('threw:', e instanceof Error ? e.stack : JSON.stringify(e)); process.exit(1); });
