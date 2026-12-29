// Tests for the client's private plan page: npx tsx scripts/client-plan-test.ts
// Made-up plans in an in-memory database; nothing live is read or written.
import { createClient } from '@supabase/supabase-js';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { hasClientPage } from '../src/lib/mealPlan/brands';
import { fitPortions, type RecipeItem } from '../src/lib/mealPlan/nutrition';
import { createHash } from 'node:crypto';
import { plain } from '../src/lib/clientPlan/foods';
import { systemFor, type Recipe } from '../src/lib/mealPlan/recipes';
import { mealsLeftOut, personalFrom } from '../src/lib/mealPlan/personal';
import { cleanSteps, splitMethod, stepsOf } from '../src/lib/mealPlan/steps';
import { calculateTargets, type MealSlot } from '../src/lib/mealPlan/targets';
import { chargedDays, chargeOf, nextMeal, roughKcal, type OtherSize } from '../src/lib/clientPlan/charge';
import { dayTotals, EATING_OUT, plannedKcal } from '../src/lib/clientPlan/plan';
import { activeLinkPath, offPlanWeek, openPlan, PlanSaveError, savePlanAction, turnLinkOff, turnLinkOn } from '../src/lib/clientPlan/server';
import { buildClientPlan, recipeKeys } from '../src/lib/clientPlan/view';
import { fillWeek, maltaToday, mondayOf, plusDays, weekday } from '../src/lib/clientPlan/week';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : extra); };

// ── fixtures ─────────────────────────────────────────────────────────────
const PROTEINS = ['chicken_breast', 'cod', 'eggs', 'sirloin_steak'];
function planState(meals: 2 | 3, seed: number) {
  const targets = calculateTargets({ sex: 'Male', age: 30, heightCm: 187, weightKg: 91.7, sessionsPerWeek: 4, mealsPerDay: meals, hasMedicalCondition: true, takesMedication: false, fatLossGoal: true });
  const recipes: Recipe[] = targets.meals.flatMap((m) => PROTEINS.map((p, i) => {
    const items: RecipeItem[] = [{ ingredientId: p, grams: 180, role: 'protein' }, { ingredientId: 'potatoes', grams: 300 + seed, role: 'carb' }, { ingredientId: 'butter', grams: 8 + i + seed, role: 'fixed' }];
    return { slot: m.slot, name: `${m.label} ${p} ${seed}`, method: 'Cook it. Serve it.', photoQuery: '', mainProteinId: p, mainCarbId: 'potatoes', fit: fitPortions(items, m) };
  }));
  const rules = { excludedTags: [], excludedIngredientIds: ['peanut_butter'], excludedTerms: ['secret-allergy'], avoidDishStyles: [], preferredIngredientIds: [], exclusionNote: 'All your meals are secret-allergy free.', unclear: ['secret-note'] };
  const intake = { firstName: 'Alex', fullName: 'Alex Secretsurname', targets: { heightCm: 187, weightKg: 91.7 }, rules, cookingTime: '30 min', mealStyle: '', flags: [{ code: 'medical_condition', message: 'secret-medical' }] };
  return { intake, targets, recipes, photos: Object.fromEntries(recipes.map((r) => [r.name, { url: `https://x.test/${r.name}.jpg` }])) };
}
const db: FakeDb = {
  meal_plan_links: [], meal_plan_client_meals: [], meal_plan_kitchen_runs: [], meal_plan_shopping: [], meal_plan_progress: [], meal_plan_training: [], shops: [], shop_products: [], shop_branches: [], food_costs: [],
  meal_plan_requests: [{ id: 'reqA', source: 'vitality' }, { id: 'reqB', source: 'vitality' }, { id: 'reqC', source: 'vitality' }, { id: 'reqD', source: 'unknown_gym' }, { id: 'reqE', source: 'ironbodyfit' }],
  meal_plans: [
    { id: 'planA', request_id: 'reqA', version: 1, status: 'ready', approved_at: '2026-01-01', state: planState(3, 1) },
    { id: 'planB', request_id: 'reqB', version: 1, status: 'ready', approved_at: '2026-01-01', state: planState(2, 2) },
    { id: 'planC', request_id: 'reqC', version: 1, status: 'ready', approved_at: null, state: planState(2, 3) },
    { id: 'planE', request_id: 'reqE', version: 1, status: 'ready', approved_at: '2026-01-01', state: planState(2, 3) },
    { id: 'planD', request_id: 'reqD', version: 1, status: 'ready', approved_at: '2026-01-01', state: planState(2, 3) },
  ],
};
const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
const tokenOf = async (req: string) => (await activeLinkPath(admin, req))?.replace('/plan/', '') ?? '';
const refused = async (f: () => Promise<unknown>) => { try { await f(); return false; } catch (e) { return e instanceof PlanSaveError; } };

async function main() {
  // ── week ────────────────────────────────────────────────────────────────
  const opts = (s: string, p = PROTEINS) => p.map((x, i) => ({ key: `${s}${i}`, mainProteinId: x }));
  const w = fillWeek([opts('l'), opts('d')]);
  check('same plan in, same week out', JSON.stringify(w) === JSON.stringify(fillWeek([opts('l'), opts('d')])));
  check('seven days per meal, every option used', w.every((m) => m.length === 7 && new Set(m).size === 4));
  check('never the same meal two days running, Sunday to Monday included', w.every((m) => m.every((k, d) => k !== m[(d + 1) % 7])));
  check('no day repeats its main protein when it can be avoided', w[0].every((k, d) => k[1] !== w[1][d][1]));
  check('one to six options still fill the week', [1, 2, 3, 5, 6].every((n) => fillWeek([Array.from({ length: n }, (_, i) => ({ key: `${i}`, mainProteinId: 'x' }))])[0].length === 7));

  // ── midnight in Malta ───────────────────────────────────────────────────
  check('winter: 22:59 UTC is still the same day', maltaToday(new Date('2026-12-22T22:59:59Z')) === '2026-12-22');
  check('winter: 23:00 UTC is the next day', maltaToday(new Date('2026-12-22T23:00:00Z')) === '2026-12-23');
  check('summer: 22:00 UTC is the next day', maltaToday(new Date('2026-07-01T21:59:59Z')) === '2026-07-01' && maltaToday(new Date('2026-07-01T22:00:00Z')) === '2026-07-02');
  check('weeks start on Monday, over a new year too', mondayOf('2027-01-01') === '2026-12-28' && weekday('2026-12-28') === 0 && plusDays('2026-12-31', 1) === '2027-01-01');

  // ── the daily charge ────────────────────────────────────────────────────
  // p = as planned, o = something else, s = skipped, . = nothing yet
  const ms = (x: string) => [...x].map((c) => ({ eaten: c === 'p', other: c === 'o' ? { size: 'bigger' as const, note: null, kcal: 1 } : c === 's' ? { size: 'skipped' as const, note: null, kcal: 0 } : null }));
  const tiers = (list: Record<string, string | null>) => Object.entries(list).filter(([k, v]) => chargeOf(ms(k)) !== v).map(([k]) => `${k}=${chargeOf(ms(k))}`);
  const three = tiers({ '...': null, 'p..': 'spark', '.o.': 'spark', 'pp.': 'charged', 'oo.': 'charged', ppp: 'vital', ppo: 'vital', opo: 'charged', ooo: 'charged', 's..': null, sss: null, 'ps.': 'spark', pps: 'charged' });
  const two = tiers({ '..': null, 'p.': 'spark', '.o': 'spark', pp: 'vital', po: 'vital', oo: 'charged', ps: 'spark', ss: null });
  check('3-meal tiers', !three.length, three);
  check('2-meal tiers', !two.length, two);
  check('a day counts from Charged up', chargedDays(['ppp', 'opo', 'pp.', 'p..', '...', 'sss', 'ooo'].map((x) => ({ date: '', meals: ms(x) as never }))) === 4);
  check('rough guess: x1, x1.5, x2, 0, nearest 50', (['same', 'bigger', 'much_bigger', 'skipped'] as const).map((s) => roughKcal(663, s)).join() === '650,1000,1350,0');
  const nd = ['2026-12-22', '2026-12-23'].map((date) => ({ date, meals: ['breakfast', 'lunch', 'dinner'].map((slot) => ({ slot, choice: 'x', eaten: false, other: null })) as never }));
  check('next meal: later today, then tomorrow, and from today when logging yesterday', [['2026-12-22', '2026-12-22', 'lunch'], ['2026-12-22', '2026-12-22', 'dinner'], ['2026-12-23', '2026-12-22', 'breakfast']].map(([t, d, s]) => { const n = nextMeal(nd, t, d, s as MealSlot)!; return `${n.date.slice(8)}${n.slot}`; }).join() === '22dinner,23breakfast,23breakfast');

  // ── steps ───────────────────────────────────────────────────────────────
  check('old method splits by sentence, no timers', JSON.stringify(splitMethod('Roast at 200°C for 35 minutes. Serve.')) === JSON.stringify([{ text: 'Roast at 200°C for 35 minutes.', minutes: null }, { text: 'Serve.', minutes: null }]));
  check('stated minutes kept, invented minutes dropped', cleanSteps([{ text: 'Simmer for 10 minutes.', minutes: 10 }, { text: 'Fry until golden.', minutes: 8 }, { text: 'Bake 12–15 min.', minutes: 15 }]).map((s) => s.minutes).join() === '10,,15');
  check('temperature is never read as minutes', cleanSteps([{ text: 'Roast at 200°C until crisp.', minutes: 200 }])[0].minutes === null);
  check('no steps saved: falls back to the method', stepsOf({ method: 'A. B.' }).length === 2);

  // ── brands ──────────────────────────────────────────────────────────────
  check('private page is for Vitality plans only', hasClientPage('vitality') && !hasClientPage('ironbodyfit') && !hasClientPage('unknown_gym') && !hasClientPage(null));

  // ── made for them ───────────────────────────────────────────────────────
  const answers = { training_days: '4', training_time: 'Early morning', cooking_confidence: '2', diet: ['Vegetarian'], meals_wanted: ['Breakfast', 'Dinner', 'Dessert'], allergies_detail: 'secret-allergy', conditions_detail: 'secret-medical', medications_detail: 'secret-pill', weight: '91.7' };
  const mine = personalFrom(answers, { dishes: ['chicken stir-fry'], wishes: ['misses pizza'] });
  check('the brief carries their answers, never health ones', /4 days a week, early morning/.test(mine.brief.join()) && /beginner/.test(mine.brief.join()) && /misses pizza/.test(mine.brief.join()) && !/secret|91\.7/.test(JSON.stringify(mine)), mine);
  check('confidence 1 to 10 covers every step', ['1', '10'].every((n) => /In the kitchen/.test(personalFrom({ cooking_confidence: n }, { dishes: [], wishes: [] }).brief.join())));
  check('meals the plan can’t include are flagged', mealsLeftOut(answers, 2).join() === 'Breakfast,Dessert' && mealsLeftOut(answers, 3).join() === 'Dessert');
  const own = planState(2, 5);
  own.recipes[0].basedOn = 'chicken stir-fry';
  const forThem = buildClientPlan({ planId: 'x', today: '2026-12-22', saved: [], training: null, state: { ...own, intake: { ...own.intake, personal: mine, rules: { ...own.intake.rules, preferredIngredientIds: ['cod', 'potatoes'] } } } as never });
  check('each dish says why it is theirs', forThem.recipes[0].why === 'Your chicken stir-fry, made to fit your plan.' && forThem.recipes[1].why === 'Picked because you like cod.', forThem.recipes.slice(0, 2).map((r) => r.why));
  check('likes and training time reach the page, the brief does not', forThem.likes[0] === 'potatoes' && forThem.usualTraining === 'morning' && !/beginner|misses pizza|secret/.test(JSON.stringify(forThem)));

  check('foods are said the way people say them', [['white rice (dry)', 'rice'], ['plain 0% Greek yoghurt', 'Greek yoghurt'], ['tinned tuna in water (drained)', 'tuna'], ['cod fillet', 'cod'], ['Medjool dates (stoned)', 'Medjool dates']].every(([a, b]) => plain(a) === b));
  // Iron BodyFit plans are written with exactly the text they always had. If this fails, a Vitality change has leaked into gym plans.
  check('gym recipe instructions are untouched', createHash('sha256').update(systemFor({})).digest('hex').startsWith('a550186bf65305af'));
  const vit = systemFor({ personal: mine });
  check('Vitality plans get their own instructions', /2–5 short steps/.test(vit) && /2 to 4 plain words/.test(vit) && !/Iron BodyFit|1–3 sentences/.test(vit));

  // ── the link ────────────────────────────────────────────────────────────
  for (const r of ['reqA', 'reqB', 'reqC', 'reqD', 'reqE']) await turnLinkOn(admin, r);
  const [a, b, c] = [await tokenOf('reqA'), await tokenOf('reqB'), await tokenOf('reqC')];
  const now = new Date('2026-12-22T09:00:00Z'); // a Tuesday
  check('tokens are long and different', a.length === 43 && a !== b);
  await turnLinkOn(admin, 'reqA');
  check('approving again keeps the same link', (await tokenOf('reqA')) === a);
  check('wrong link does not open', !(await openPlan(admin, 'x'.repeat(43), now)) && !(await openPlan(admin, '', now)) && !(await openPlan(admin, 'a,b', now)));
  check('unapproved plan does not open', !(await openPlan(admin, c, now)));
  const A = (await openPlan(admin, a, now))!;
  const B = (await openPlan(admin, b, now))!;
  check('3-meal and 2-meal plans open', A.plan.slots.length === 3 && B.plan.slots.length === 2 && A.plan.days.length === 14);
  check('gym and unknown plans never open here', !(await openPlan(admin, await tokenOf('reqE'), now)) && !(await openPlan(admin, await tokenOf('reqD'), now)));
  const sent = JSON.stringify(A.plan);
  check('nothing private is sent to the browser', !/secret|91\.7|187|weightKg|heightCm|peanut|email|flags|rules|planA|reqA/i.test(sent), sent.match(/secret|91\.7|187|weightKg|heightCm|peanut|email|flags|rules|planA|reqA/i)?.[0]);

  // ── totals, swaps, eating out ───────────────────────────────────────────
  const today = B.plan.today;
  const day = (p: typeof B) => p.plan.days.find((d) => d.date === today)!;
  const before = day(B);
  const lunch = before.meals.find((m) => m.slot === 'lunch')!;
  const other = B.plan.recipes.find((r) => r.slot === 'lunch' && r.key !== lunch.choice)!;
  await savePlanAction(admin, B, { action: 'swap', day: today, slot: 'lunch', choice: other.key });
  let B2 = (await openPlan(admin, b, now))!;
  const dinner = B.plan.recipes.find((r) => r.key === before.meals.find((m) => m.slot === 'dinner')!.choice)!;
  const t = dayTotals(B2.plan, day(B2).meals);
  check('swap is saved and the day adds up to the chosen meals', (['kcal', 'protein', 'carbs', 'fat'] as const).every((k) => t[k] === other[k] + dinner[k]), t);
  await savePlanAction(admin, B2, { action: 'eat', day: today, slot: 'lunch', eaten: true });
  B2 = (await openPlan(admin, b, now))!;
  check('ticking eaten keeps the swap', day(B2).meals[0].eaten && day(B2).meals[0].choice === other.key);
  await savePlanAction(admin, B2, { action: 'swap', day: today, slot: 'dinner', choice: EATING_OUT });
  B2 = (await openPlan(admin, b, now))!;
  const out = dayTotals(B2.plan, day(B2).meals);
  const kept = B2.plan.slots.find((s) => s.slot === 'dinner')!.kcal;
  check('eating out counts its calories only', out.kcal === other.kcal + kept && out.protein === other.protein && out.carbs === other.carbs && out.fat === other.fat, out);
  await savePlanAction(admin, B2, { action: 'training', training: 'midday' });
  check('training time is remembered', (await openPlan(admin, b, now))!.plan.training === 'midday');

  // ── something else ──────────────────────────────────────────────────────
  const say = (body: object) => savePlanAction(admin, B2, { day: today, ...body });
  const reopen = async () => day((B2 = (await openPlan(admin, b, now))!)).meals;
  await say({ action: 'other', slot: 'lunch', size: 'bigger', note: '  pizza \n with  friends ' });
  let m = await reopen();
  const guess = roughKcal(plannedKcal(B2.plan, m[0]), 'bigger');
  check('something else replaces the tick, keeps the swap, tidies the note', !m[0].eaten && m[0].other?.size === 'bigger' && m[0].other.note === 'pizza with friends' && m[0].other.kcal === guess && guess % 50 === 0 && m[0].choice === other.key, m[0]);
  await say({ action: 'other', slot: 'dinner', size: 'same' });
  m = await reopen();
  check('something else at an eating-out meal goes by its set-aside calories', m[1].other?.kcal === roughKcal(kept, 'same') && chargeOf(m) === 'charged');
  const coach = await offPlanWeek(admin, ['reqA', 'reqB'], now);
  check('the coach sees it, newest first', coach.length === 1 && coach[0].requestId === 'reqB' && coach[0].meals.map((x) => x.slot).join() === 'dinner,lunch' && coach[0].meals[1].note === 'pizza with friends' && coach[0].planned === 0, coach);
  check('the coach list is the last seven days', (await offPlanWeek(admin, ['reqB'], new Date('2026-12-28T09:00:00Z'))).length === 1 && !(await offPlanWeek(admin, ['reqB'], new Date('2026-12-29T09:00:00Z'))).length && !(await offPlanWeek(admin, [], now)).length);
  await say({ action: 'other', slot: 'dinner', size: 'skipped' });
  m = await reopen();
  check('it can be changed; a skipped meal doesn’t charge', m[1].other?.size === 'skipped' && m[1].other.kcal === 0 && chargeOf(m) === 'spark');
  await say({ action: 'other', slot: 'dinner', size: null });
  await say({ action: 'eat', slot: 'lunch', eaten: true });
  m = await reopen();
  check('it can be undone, or turned into eaten as planned', !m[1].other && !m[1].eaten && m[0].eaten && !m[0].other && !(await offPlanWeek(admin, ['reqB'], now)).length);
  await say({ action: 'eat', slot: 'dinner', eaten: true });
  check('eating out ticked as eaten is a planned meal', chargeOf(await reopen()) === 'vital');
  await say({ action: 'eat', slot: 'dinner', eaten: false });
  check('made-up sizes, long notes and tomorrow are refused', (await Promise.all([{ size: 'huge' }, { size: undefined }, { size: 'same', note: 'x'.repeat(141) }, { size: 'same', note: 5 }, { size: 'same', day: plusDays(today, 1) }, { size: 'same', slot: 'breakfast' }].map((x) => refused(() => say({ action: 'other', slot: 'lunch', ...x }))))).every(Boolean));

  // ── what must be refused ────────────────────────────────────────────────
  const foreign = A.plan.recipes.find((r) => r.slot === 'lunch')!.key;
  const save = (body: unknown) => () => savePlanAction(admin, B2, body);
  check('another client’s recipe is refused', await refused(save({ action: 'swap', day: today, slot: 'lunch', choice: foreign })));
  check('a dinner can’t be put at lunch', await refused(save({ action: 'swap', day: today, slot: 'lunch', choice: dinner.key })));
  check('a meal the plan doesn’t have is refused', await refused(save({ action: 'eat', day: today, slot: 'breakfast' as MealSlot, eaten: true })));
  check('tomorrow can’t be ticked, tomorrow can be swapped', await refused(save({ action: 'eat', day: plusDays(today, 1), slot: 'lunch', eaten: true })) && !(await refused(save({ action: 'swap', day: plusDays(today, 1), slot: 'lunch', choice: other.key }))));
  check('old, far and made-up days are refused', (await Promise.all([plusDays(today, -2), plusDays(today, 40), '2026-02-31', 'x', null].map((d) => refused(save({ action: 'swap', day: d, slot: 'lunch', choice: other.key }))))).every(Boolean));
  check('nonsense is refused', (await Promise.all([null, {}, { action: 'drop' }, { action: 'training', training: 'night' }, { action: 'eat', day: today, slot: 'lunch', eaten: 'yes' }].map((x) => refused(save(x))))).every(Boolean));

  // ── midnight ────────────────────────────────────────────────────────────
  const late = (await openPlan(admin, b, new Date('2026-12-22T22:59:00Z')))!;
  const after = (await openPlan(admin, b, new Date('2026-12-22T23:01:00Z')))!;
  check('the day changes at midnight in Malta', late.plan.today === '2026-12-22' && after.plan.today === '2026-12-23');
  check('a new day starts with nothing logged and no tier', after.plan.days.find((d) => d.date === '2026-12-23')!.meals.every((m) => !m.eaten && !m.other) && chargeOf(after.plan.days.find((d) => d.date === '2026-12-23')!.meals) === null);
  check('a tick just after midnight still saves to yesterday', !(await refused(() => savePlanAction(admin, after, { action: 'eat', day: '2026-12-22', slot: 'dinner', eaten: true }))));

  await savePlanAction(admin, after, { action: 'other', day: '2026-12-22', slot: 'dinner', size: 'much_bigger', note: 'party' });
  const before2 = day((await openPlan(admin, b, now))!).meals[1].other!;

  // ── rebuilt plan ────────────────────────────────────────────────────────
  db.meal_plans.push({ id: 'planB2', request_id: 'reqB', version: 2, status: 'ready', approved_at: null, state: planState(2, 9) });
  check('an unapproved rebuild never shows', (await openPlan(admin, b, now))!.planId === 'planB');
  db.meal_plans.find((p) => p.id === 'planB')!.approved_at = null;
  check('link closed while the rebuild waits for approval', !(await openPlan(admin, b, now)));
  db.meal_plans.find((p) => p.id === 'planB2')!.approved_at = '2026-01-02';
  const N = (await openPlan(admin, b, now))!;
  check('same link opens the rebuilt plan', N.planId === 'planB2');
  check('every meal is a recipe of the new plan', N.plan.days.every((d) => d.meals.every((m) => m.choice === EATING_OUT || N.plan.recipes.some((r) => r.key === m.choice && r.slot === m.slot))));
  check('old swap dropped, eaten tick and eating out kept', day(N).meals[0].choice !== other.key && day(N).meals[0].eaten && day(N).meals[1].choice === EATING_OUT);
  check('something else and its guess stay the same after a rebuild', JSON.stringify(day(N).meals[1].other) === JSON.stringify(before2) && before2.note === 'party');

  // ── small edits keep the client's swaps ─────────────────────────────────
  const st = planState(2, 2);
  const renamed = st.recipes.map((r) => ({ ...r, name: `${r.name} new`, method: 'Other words.' }));
  check('renaming a recipe keeps its key', recipeKeys(st.recipes).join() === recipeKeys(renamed).join());

  // ── an edit that fails its checks, and turning the link off ─────────────
  db.meal_plans[0].status = 'needs_review';
  check('approved plan that now fails its checks is closed', !(await openPlan(admin, a, now)));
  db.meal_plans[0].status = 'ready';
  await turnLinkOff(admin, 'reqA');
  check('turned-off link does not open', !(await openPlan(admin, a, now)) && (await activeLinkPath(admin, 'reqA')) === null);
  await turnLinkOn(admin, 'reqA');
  const a2 = await tokenOf('reqA');
  check('turned on again: new address opens, old one stays closed', a2 !== a && !!(await openPlan(admin, a2, now)) && !(await openPlan(admin, a, now)));

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main();
