// Tests for town, nearby shops and budget on Vitality plan pages:
// npx tsx scripts/budget-test.ts
// Made-up plans and shops in memory; the real shop list is only read from its file.
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import type { createAdminClient } from '../src/lib/supabase/admin';
import { budgetSwaps, dishBand, EURO, levelFromForm, levelOfEuro } from '../src/lib/clientPlan/budget';
import { allBands, type Band } from '../src/lib/clientPlan/foodCosts';
import type { ClientPlan, ClientRecipe } from '../src/lib/clientPlan/plan';
import { activeLinkPath, openPlan, PlanSaveError, savePlanAction, turnLinkOn } from '../src/lib/clientPlan/server';
import { publicBranches } from '../src/lib/clientPlan/shops';
import type { ClientShop } from '../src/lib/clientPlan/shopping';
import { allowedIngredients, type FoodRules } from '../src/lib/mealPlan/intake';
import { kitchenProblems, kitchenPrompt, type KitchenAsk } from '../src/lib/mealPlan/kitchen';
import { fitPortions, INGREDIENT_BY_ID } from '../src/lib/mealPlan/nutrition';
import type { Recipe } from '../src/lib/mealPlan/recipes';
import { calculateTargets } from '../src/lib/mealPlan/targets';
import type { ListedBranch, ListedShop } from '../src/lib/shops/directory';
import { awayText, directionsUrl, km, nearestTown, opening, openNow, shopsNear, type PublicBranch } from '../src/lib/shops/near';
import { CENTRES, islandOf, TOWNS } from '../src/lib/shops/towns';
import { fakeFetch, type FakeDb } from './client-plan-fake-db';

let fail = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : extra); };
const towns = [...TOWNS.Malta, ...TOWNS.Gozo];

async function main() {
  // ── towns and distances ─────────────────────────────────────────────────
  check('every town has a middle, on its own island', towns.every((t) => CENTRES[t] && (CENTRES[t][0] > 36.01) === (islandOf(t) === 'Gozo')) && Object.keys(CENTRES).length === 68, towns.filter((t) => !CENTRES[t]));
  check('Sliema to Valletta is about 1.9 km', Math.abs(km(CENTRES.Sliema, CENTRES.Valletta) - 1.86) < 0.15, km(CENTRES.Sliema, CENTRES.Valletta));
  check('standing in a town finds that town; London finds none', towns.every((t) => nearestTown(CENTRES[t]) === t) && nearestTown([51.5, -0.12]) === null);

  const file = JSON.parse(readFileSync('data/malta-shops.json', 'utf8')) as { shops: ListedShop[]; branches: ListedBranch[] };
  const shop = new Map(file.shops.map((s) => [s.id, s]));
  const all: PublicBranch[] = file.branches.filter((b) => !b.hidden).map((b) => ({ id: b.key, shop: b.shop, shopName: shop.get(b.shop)!.name, kind: shop.get(b.shop)!.kind, name: b.name, address: b.address, town: b.town, at: b.lat === null ? null : [b.lat, b.lng!], hours: b.hours, confirmed: b.confirmed, osm: b.osm }));
  const big = (t: string) => shopsNear(all, t, null).filter((s) => s.kind === 'supermarket').slice(0, 3);
  check('every town gets three supermarkets, never across the channel', towns.every((t) => big(t).length === 3 && shopsNear(all, t, null).every((s) => islandOf(s.town) === islandOf(t))), towns.filter((t) => big(t).length !== 3));
  check('nearest first, one branch a shop', towns.every((t) => { const n = shopsNear(all, t, null); const d = n.filter((s) => s.km !== null).map((s) => s.km!); return new Set(n.map((s) => s.shop)).size === n.length && d.every((x, i) => !i || d[i - 1] <= x); }));
  // A branch whose pin is nowhere near its town would send people the wrong way.
  const far = all.filter((b) => b.at && km(b.at, CENTRES[b.town]) > 4.5);
  check('every pin is near the town it says', far.length === 0, far.map((b) => `${b.shopName} ${b.name} ${b.town} ${km(b.at!, CENTRES[b.town]).toFixed(1)}`));
  for (const t of ['Sliema', 'Dingli', 'Victoria']) console.log('     ', t, big(t).map((s) => `${s.shopName}: ${awayText(s)}`).join(' | '));
  check('distances read well', [0.05, 0.44, 0.96, 1.23, 12.4].map((x) => awayText({ km: x, town: 'X' })).join() === 'Under 100 m away,About 400 m away,About 1 km away,About 1.2 km away,About 12 km away' && awayText({ km: null, town: 'Mosta' }) === 'In Mosta');
  check('directions go to the pin, or the address', directionsUrl({ at: [35.9, 14.5], shopName: 'A', address: null, town: 'Mosta' }).endsWith('destination=35.9%2C14.5') && directionsUrl({ at: null, shopName: 'A & B', address: '1 St', town: 'Mosta' }).endsWith('A%20%26%20B%2C%201%20St%2C%20Mosta%2C%20Malta'));

  // ── opening hours ───────────────────────────────────────────────────────
  const at = (h: string, d: number) => JSON.stringify(opening(h, d));
  check('hours are read day by day', at('Mo-Sa 07:00-19:00; Su 08:00-12:00', 6) === '[["08:00","12:00"]]' && at('Mo-Sa 07:00-19:00', 6) === '[]' && at('Su-We 07:00-20:00; Th-Sa 07:00-22:00', 1) === '[["07:00","20:00"]]' && at('Mo-Th,Sa 07:00-19:00; Fr 07:00-20:00', 5) === '[["07:00","19:00"]]');
  check('split days, holidays, 24/7 and the unreadable', at('Mo-Sa 07:00-13:00,16:00-19:00', 0) === '[["07:00","13:00"],["16:00","19:00"]]' && at('Mo-Sa 07:00-13:00; 16:00-19:00', 0) === '[["07:00","13:00"],["16:00","19:00"]]' && at('PH,Mo-Su 08:00-20:00', 2) === '[["08:00","20:00"]]' && at('Mo-Fr 08:00-20:00; PH Mo-Fr 09:00-12:00', 2) === '[["08:00","20:00"]]' && at('Mo-Su 08:00-20:00; PH 08:00-13:00+', 2) === '[["08:00","20:00"]]' && at('Mo-Fr 08:00-12:00+', 0) === 'null' && at('24/7', 3) === '[["00:00","24:00"]]' && at('Mo-Tu 07:00-19:00; Su closed', 6) === '[]');
  const odd = [...new Set(file.branches.map((b) => b.hours).filter(Boolean))].filter((h) => [0, 1, 2, 3, 4, 5, 6].every((d) => opening(h!, d) === null));
  check('nearly every listing in the file can be read', odd.length <= 1, odd);
  const sat = (t: string) => new Date(`2026-12-26T${t}:00+01:00`);
  check('open, closed, opens later, in Malta time', openNow('Mo-Sa 07:00-19:00', sat('18:59'))!.text === 'Open until 19:00' && openNow('Mo-Sa 07:00-19:00', sat('19:00'))!.text === 'Closed now' && openNow('Mo-Sa 07:00-19:00', sat('06:00'))!.text === 'Opens at 07:00' && openNow('Mo-Sa 07:00-19:00', new Date('2026-12-26T23:30:00Z'))!.text === 'Closed today' && openNow(null) === null);

  // ── budgets ─────────────────────────────────────────────────────────────
  check('an amount lands on a level', [EURO.min, 60, 61, 100, 101, EURO.max].map(levelOfEuro).join() === 'low,low,medium,medium,high,high');
  check('their form fills it in', levelFromForm(['Cooking for: Just me', 'Food budget: Budget-friendly']) === 'low' && levelFromForm(['Food budget: Not a concern']) === 'any' && levelFromForm([]) === null);
  const bands = allBands([{ ingredient_id: 'salmon', band: 'low' }, { ingredient_id: 'gold', band: 'high' }, { ingredient_id: 'eggs', band: 'huge' }]);
  check('the coach’s changes win, nonsense is ignored', bands.salmon === 'low' && allBands().salmon === 'high' && bands.eggs === 'low' && !('gold' in bands) && Object.keys(bands).length === INGREDIENT_BY_ID.size);

  const R = (key: string, protein: string, cost: Band, extra: ClientRecipe['ingredients'] = []): ClientRecipe => ({ key, slot: 'dinner', name: key, photo: null, similar: false, minutes: null, why: null, kcal: 1, protein: 1, carbs: 1, fat: 1, steps: [], rating: null, kitchen: null, ingredients: [{ id: protein, food: '', name: '', group: 'protein', grams: 200, cost }, { id: 'potatoes', food: '', name: '', group: 'carb', grams: 300, cost: 'low' }, ...extra] });
  const recipes = [R('salmon', 'salmon', 'high'), R('beef', 'beef_mince_5', 'medium'), R('egg', 'eggs', 'low'), R('tuna', 'tuna_canned', 'low')];
  check('a dish is judged by what it’s built on; pinches don’t count', recipes.map((r) => dishBand(r).band).join() === 'high,medium,low,low' && dishBand(R('x', 'eggs', 'low', [{ id: 'almonds', food: '', name: '', group: 'fat', grams: 10, cost: 'high' }, { id: 'maple_syrup', food: '', name: '', group: 'flavour', grams: null, cost: 'high' }])).points === 0);
  const week = ['21', '22', '23', '24', '25', '26', '27'].map((d) => `2026-12-${d}`);
  const P = (choices: string[], today = '2026-12-22', x: object[] = []): ClientPlan => ({ today, recipes, days: week.map((date, i) => ({ date, meals: [{ slot: 'dinner', choice: choices[i], eaten: false, other: null, ...x[i] }] })) }) as unknown as ClientPlan;
  const seven = P(['salmon', 'salmon', 'beef', 'out', 'salmon', 'out', 'salmon'], '2026-12-22', [{}, {}, {}, {}, { eaten: true }]);
  const low = budgetSwaps(seven, '2026-12-21', 'low', null);
  check('low: every dearer meal still to come, never past, eaten or eating out', low.map((s) => s.day.slice(-2)).join() === '22,23,27', low.map((s) => s.day));
  check('medium: only the expensive ones; high and any: none', budgetSwaps(seven, '2026-12-21', 'medium', null).map((s) => s.day.slice(-2)).join() === '22,27' && !budgetSwaps(seven, '2026-12-21', 'high', null).length && !budgetSwaps(seven, '2026-12-21', 'any', null).length && !budgetSwaps(seven, '2026-12-21', null, null).length);
  const rich = budgetSwaps(P(Array(7).fill('salmon'), '2026-12-21'), '2026-12-21', 'low', null);
  const got = rich.map((s) => s.to.key);
  check('it doesn’t serve one cheap dish all week', got.every((k, i) => k !== got[i - 1]) && ['egg', 'tuna'].every((k) => got.filter((x) => x === k).length <= 3), got);
  check('without prices there’s never a euro amount', rich.every((s) => s.saves === null));
  const S = (cents: Record<string, number>): ClientShop => ({ id: 's', name: 's', prices: Object.entries(cents).map(([id, c]) => ({ id, name: id, packG: 100, cents: c, byWeight: true, checked: '2026-12-22' })) });
  const real = budgetSwaps(P(['salmon', 'salmon', 'egg', 'egg', 'egg', 'egg', 'egg']), '2026-12-21', 'low', S({ salmon: 300, beef_mince_5: 200, potatoes: 10, tuna_canned: 400, eggs: 50 }));
  check('real prices win: a “cheap” dish that costs more here isn’t offered', real.length > 0 && real.every((s) => s.to.key !== 'tuna' && s.saves! > 0), real);

  // ── saving, on the server ───────────────────────────────────────────────
  const rules = (x: Partial<FoodRules> = {}): FoodRules => ({ excludedTags: [], excludedIngredientIds: [], excludedTerms: [], avoidDishStyles: [], preferredIngredientIds: ['eggs'], exclusionNote: 'secret-note', unclear: [], ...x });
  const targets = calculateTargets({ sex: 'Female', age: 30, heightCm: 165, weightKg: 65, sessionsPerWeek: 3, mealsPerDay: 2, hasMedicalCondition: false, takesMedication: false, fatLossGoal: true });
  const meal = targets.meals[0];
  const dish = (name: string, protein: string, extra: { ingredientId: string; grams: number; role: 'fixed' }[] = [], m = meal): Recipe => ({ slot: m.slot, name, method: 'Boil the potatoes. Grill the rest and serve.', photoQuery: 'x', mainProteinId: protein, mainCarbId: 'potatoes', fit: fitPortions([{ ingredientId: protein, grams: 250, role: 'protein' }, { ingredientId: 'potatoes', grams: 400, role: 'carb' }, { ingredientId: 'butter', grams: 10, role: 'fixed' }, ...extra], m) });
  const intake = { firstName: 'Alex', fullName: 'Alex Secretsurname', targets: {}, rules: rules(), cookingTime: '30 min', mealStyle: '', flags: [], personal: { brief: ['Food budget: Budget-friendly', 'secret-brief'], dishes: [], usualTraining: null } };
  const state = { intake, targets, recipes: targets.meals.flatMap((m) => ['chicken_breast', 'salmon', 'eggs', 'sirloin_steak'].map((p) => dish(`${m.label} ${p}`, p, [], m))), photos: {} };
  const db: FakeDb = {
    meal_plan_links: [], meal_plan_client_meals: [], meal_plan_kitchen_runs: [], meal_plan_shopping: [], meal_plan_progress: [], meal_plan_training: [], shop_products: [], food_costs: [{ ingredient_id: 'eggs', band: 'high' }],
    shops: [{ id: 'a', name: 'Example A', live: false, kind: 'supermarket', status: 'asked', contact_note: 'secret-contact' }],
    shop_branches: [{ id: 'b1', shop_id: 'a', name: 'One', address: null, town: 'Mosta', lat: 35.9, lng: 14.4, hours: null, confirmed: true, from_osm: true, hidden: false, note: 'secret-shop-note' }, { id: 'b2', shop_id: 'a', name: 'Two', address: null, town: 'Mosta', lat: null, lng: null, hours: null, confirmed: true, from_osm: false, hidden: true, note: null }],
    meal_plan_requests: [{ id: 'r1', source: 'vitality' }, { id: 'r2', source: 'vitality' }],
    meal_plans: ['1', '2'].map((n) => ({ id: `p${n}`, request_id: `r${n}`, version: 1, status: 'ready', approved_at: 'x', state })),
  };
  const admin = createClient('http://db.test', 'key', { global: { fetch: fakeFetch(db) }, auth: { persistSession: false } }) as unknown as ReturnType<typeof createAdminClient>;
  await turnLinkOn(admin, 'r1'); await turnLinkOn(admin, 'r2');
  const open = async (r = 'r1') => (await openPlan(admin, (await activeLinkPath(admin, r))!.replace('/plan/', '')))!;
  const say = async (body: object) => savePlanAction(admin, await open(), { action: 'area', ...body });
  const no = async (body: object) => { try { await say(body); return false; } catch (e) { return e instanceof PlanSaveError; } };
  const first = (await open()).plan;
  check('starts with no town and the form’s budget', JSON.stringify(first.area) === '{"town":null,"budget":"low","euro":null}', first.area);
  check('the coach’s food cost reaches the plan', first.recipes.flatMap((r) => r.ingredients).find((i) => i.id === 'eggs')!.cost === 'high');
  await say({ town: 'Sliema', budget: 'medium', euro: null });
  check('town and level are kept', JSON.stringify((await open()).plan.area) === '{"town":"Sliema","budget":"medium","euro":null}');
  await say({ town: 'Victoria', budget: 'any', euro: 55, lat: 35.9, lng: 14.5 });
  check('an amount decides the level, and no position is ever kept', JSON.stringify((await open()).plan.area) === '{"town":"Victoria","budget":"low","euro":55}' && !/35\.9|14\.5/.test(JSON.stringify(db.meal_plan_links)));
  check('too low, too high, half euros, odd towns and odd budgets are refused', (await Promise.all([{ town: 'Sliema', euro: 39 }, { town: 'Sliema', euro: 251 }, { town: 'Sliema', euro: 50.5 }, { town: 'Sliema', euro: '60' }, { town: 'Rome', budget: 'low' }, { budget: 'low' }, { town: 'Sliema' }, { town: 'Sliema', budget: 'toString' }].map(no))).every(Boolean));
  check('another client’s link is untouched', (await open('r2')).plan.area.town === null);
  check('calories and recipes don’t move with the budget', JSON.stringify((await open()).plan.recipes) === JSON.stringify(first.recipes) && JSON.stringify((await open()).plan.days) === JSON.stringify(first.days));
  const pub = await publicBranches(admin);
  check('clients get public facts only, and no hidden branch', pub.length === 1 && !/secret|asked|status|note/.test(JSON.stringify(pub)), pub);
  check('nothing private reaches the page', !/[Ss]ecret/.test(JSON.stringify((await open()).plan)));

  // ── my kitchen on a budget ──────────────────────────────────────────────
  const ask = { intake: { ...intake, rules: rules({ excludedTags: ['shellfish'] }), allowed: allowedIngredients(rules()), usage: null } as unknown as KitchenAsk['intake'], meal, have: ['chicken_breast', 'potatoes', 'butter', 'salmon'], love: [], avoid: [], cooking: 'medium' as const };
  const costly = Object.keys(allBands()).filter((id) => allBands()[id] === 'high');
  const tight: KitchenAsk = { ...ask, budget: { level: 'low', costly } };
  const could = (p: string) => p.split('Could buy:')[1];
  check('on a low budget costly foods aren’t offered to buy, what’s at home still is', /\nasparagus:/.test(could(kitchenPrompt(ask).prompt)) && !/\nasparagus:/.test(could(kitchenPrompt(tight).prompt)) && /\nsalmon:/.test(kitchenPrompt(tight).prompt) && kitchenPrompt(tight).prompt.includes('food bill low'));
  check('no budget, no mention', !/food bill|food budget\. Keep/.test(kitchenPrompt(ask).prompt));
  const withA = dish('Chicken and Asparagus', 'chicken_breast', [{ ingredientId: 'asparagus', grams: 100, role: 'fixed' }]);
  check('one costly food drops one recipe, not the whole answer', kitchenPrompt(tight).schema.safeParse({ recipes: [{ slot: meal.slot, name: 'x', steps: [{ text: 'Cook.', minutes: null }], photo_query: 'x', ingredients: [{ ingredient_id: 'asparagus', grams: 100, role: 'fixed' }] }] }).error?.issues.every((i) => !i.path.includes('ingredient_id')) ?? true);
  check('and code checks it, whatever the writer says', kitchenProblems(withA, tight).some((x) => x.includes('budget')) && !kitchenProblems(withA, ask).some((x) => x.includes('budget')));

  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
}
main();
