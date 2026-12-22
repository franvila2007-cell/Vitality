// Tests for the meal-plan calculation engine: npx tsx scripts/meal-plan-test.ts
import { bmrMifflin, activityFor, calculateTargets, splitMeals, type TargetsInput } from '../src/lib/mealPlan/targets';
import { recipeNutrition, fitPortions, INGREDIENT_BY_ID, KCAL_TOLERANCE } from '../src/lib/mealPlan/nutrition';
import { INGREDIENTS } from '../src/lib/mealPlan/ingredients.data';
import { buildGammaPrompt, checkGammaPrompt, COVER_HEADING, mealLine } from '../src/lib/mealPlan/gammaContent';
import type { Recipe } from '../src/lib/mealPlan/recipes';
import { validatePlan } from '../src/lib/mealPlan/validate';

let fail = 0;
function check(name: string, ok: boolean, extra = '') { if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); }
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;
const base: TargetsInput = { sex: 'Male', age: 30, heightCm: 180, weightKg: 90, sessionsPerWeek: 4, mealsPerDay: 2, hasMedicalCondition: false, takesMedication: false };

// ── BMR / activity ───────────────────────────────────────────────────────
check('BMR male 90kg 180cm 30y = 1880', bmrMifflin('Male', 30, 180, 90) === 1880);
check('BMR female 60kg 165cm 35y = 1295.25', bmrMifflin('Female', 35, 165, 60) === 1295.25);
check('0 sessions → 1.2', activityFor(0).multiplier === 1.2);
check('1–2 sessions → 1.375', activityFor(1).multiplier === 1.375 && activityFor(2).multiplier === 1.375);
check('3–5 sessions → capped at 1.375', activityFor(3).multiplier === 1.375 && activityFor(5).multiplier === 1.375);
check('6–7 sessions → capped at 1.375', activityFor(6).multiplier === 1.375 && activityFor(7).multiplier === 1.375);

// ── Standard male: 1880 × 1.375 (capped) = 2585 → 2600 maintenance, 2200 target ────
const m = calculateTargets(base);
check('maintenance 2600 (activity capped)', m.maintenanceKcal === 2600, String(m.maintenanceKcal));
check('target 2200 (400 below)', m.targetKcal === 2200 && m.deficitApplied);
check('protein 0.7 g/lb = 139 g', m.protein === 139, String(m.protein));
check('fat 0.5 g/lb = 99 g', m.fat === 99, String(m.fat));
check('carbs = remainder = 188 g', m.carbs === 188, String(m.carbs));
check('macros add up to target ±10 kcal', Math.abs(m.working.macroKcal - m.targetKcal) <= 10, String(m.working.macroKcal));
check('male goal label', m.goalLabel === 'Lose body fat and build muscle');
check('no flags', m.flags.length === 0, JSON.stringify(m.flags));
check('2 meals: lunch + dinner only', m.meals.map((x) => x.slot).join() === 'lunch,dinner');
check('meal kcal sum to target', m.meals.reduce((s, x) => s + x.kcal, 0) === m.targetKcal);
check('meal protein sums to daily', m.meals.reduce((s, x) => s + x.protein, 0) === m.protein);
check('dinner is the bigger meal by default', m.meals[1].kcal > m.meals[0].kcal);

// ── Woman, sedentary: carbs come out low and get flagged, not changed ────
const f = calculateTargets({ ...base, sex: 'Female', age: 35, heightCm: 165, weightKg: 60, sessionsPerWeek: 0, mealsPerDay: 3 });
check('female maintenance 1550', f.maintenanceKcal === 1550, String(f.maintenanceKcal));
check('female target 1150', f.targetKcal === 1150);
check('female goal label', f.goalLabel === 'Lose fat and tone muscle');
check('female carbs 46 g flagged low', f.carbs === 46 && f.flags.some((x) => x.code === 'low_carbs'), String(f.carbs));
check('female 1150 kcal flagged very low', f.flags.some((x) => x.code === 'very_low_calories'));
check('3 meals: breakfast, lunch, dinner', f.meals.map((x) => x.slot).join() === 'breakfast,lunch,dinner');

// ── Safety: no deficit ───────────────────────────────────────────────────
const uw = calculateTargets({ ...base, weightKg: 55 });
check('underweight → no deficit', !uw.deficitApplied && uw.targetKcal === uw.maintenanceKcal && uw.flags.some((x) => x.code === 'underweight'));
const minor = calculateTargets({ ...base, age: 16 });
check('under 18 → no deficit', !minor.deficitApplied && minor.flags.some((x) => x.code === 'under_18'));
const med = calculateTargets({ ...base, hasMedicalCondition: true });
check('medical condition (goal not fat loss) → no deficit', !med.deficitApplied && med.flags.some((x) => x.code === 'medical_condition'));
const medFatLoss = calculateTargets({ ...base, hasMedicalCondition: true, fatLossGoal: true });
check('medical condition + fat-loss goal → deficit kept, flagged', medFatLoss.deficitApplied && medFatLoss.targetKcal === medFatLoss.maintenanceKcal - 400 && medFatLoss.flags.some((x) => x.code === 'medical_condition'));
const pills = calculateTargets({ ...base, takesMedication: true });
check('medication only → deficit kept, flagged', pills.deficitApplied && pills.flags.some((x) => x.code === 'medication'));
const unknown = calculateTargets({ ...base, sessionsPerWeek: null });
check('activity not asked → flagged, 1.375 used', unknown.working.multiplier === 1.375 && unknown.flags.some((x) => x.code === 'activity_unknown'));

// ── Heavy client: 0.7/0.5 g/lb leaves too few carbs → flagged ────────────
const heavy = calculateTargets({ ...base, weightKg: 130, age: 40, sessionsPerWeek: 0 });
check('130 kg sedentary: target 2300', heavy.targetKcal === 2300, String(heavy.targetKcal));
check('130 kg: low carbs flagged', heavy.carbs < 100 && heavy.flags.some((x) => x.code === 'low_carbs'), String(heavy.carbs));

// ── Hungriest meal gets the bigger share ─────────────────────────────────
const lunchBig = splitMeals(2000, 140, 2, 'Midday');
check('hungry at midday → lunch bigger', lunchBig[0].kcal > lunchBig[1].kcal);
const odd = splitMeals(2350, 133, 3, null);
check('3-meal split sums exactly', odd.reduce((s, x) => s + x.kcal, 0) === 2350 && odd.reduce((s, x) => s + x.protein, 0) === 133);

// ── Ingredient library integrity ─────────────────────────────────────────
check('150 ingredients', INGREDIENTS.length === 150, String(INGREDIENTS.length));
check('unique ids', new Set(INGREDIENTS.map((i) => i.id)).size === INGREDIENTS.length);
check('every ingredient has a USDA fdc_id', INGREDIENTS.every((i) => i.fdcId > 100000 && i.usdaDescription.length > 0));
check('portion ranges sane', INGREDIENTS.every((i) => i.minG >= 0 && i.minG <= i.maxG));
check('macros ≤ 100 g per 100 g', INGREDIENTS.every((i) => i.per100g.protein + i.per100g.carbs + i.per100g.fat <= 100.5));
check('no seed oils / sweeteners / protein powder', !INGREDIENTS.some((i) => /sunflower|soybean oil|canola|rapeseed|vegetable oil|sucralose|aspartame|stevia|whey|protein powder|margarine/i.test(i.name + i.usdaDescription)));
check('olive oil is labelled raw-only', /raw/.test(INGREDIENT_BY_ID.get('olive_oil')!.name));

// ── Recipe nutrition from USDA values ────────────────────────────────────
const chicken = recipeNutrition([{ ingredientId: 'chicken_breast', grams: 200, role: 'protein' }]);
check('200 g chicken breast: 45 g protein', near(chicken.exact.protein, 45));
check('200 g chicken breast: 227 kcal (4/4/9)', near(chicken.exact.kcal, 227.16));
check('display rounds kcal to 5', chicken.display.kcal === 225);
check('items keep their fdc_id', chicken.items[0].fdcId === 171077);
const withButter = recipeNutrition([{ ingredientId: 'chicken_breast', grams: 200, role: 'protein' }, { ingredientId: 'butter', grams: 10, role: 'fixed' }]);
check('cooking fat is counted', withButter.exact.kcal - chicken.exact.kcal > 70);

// ── Portion fitting ──────────────────────────────────────────────────────
const proposed = [
  { ingredientId: 'chicken_breast', grams: 200, role: 'protein' as const },
  { ingredientId: 'potatoes', grams: 250, role: 'carb' as const },
  { ingredientId: 'courgette', grams: 150, role: 'fixed' as const },
  { ingredientId: 'butter', grams: 10, role: 'fixed' as const },
  { ingredientId: 'olive_oil', grams: 5, role: 'fixed' as const },
];
// 1170 kcal from chicken + potatoes would need >500 g potatoes: reported, not faked.
const potatoBig = fitPortions(proposed, { kcal: 1170, protein: 70 });
check('chicken + potato can\'t reach 1170 → not ok', !potatoBig.ok && potatoBig.notes.some((n) => n.includes('potatoes')), potatoBig.notes.join('; '));
const fit = fitPortions(proposed, { kcal: 780, protein: 60 });
check('fit lands within ±7.5% of 780 kcal', fit.ok, `${Math.round(fit.nutrition.exact.kcal)} kcal`);
check('fit protein within ±15%', Math.abs(fit.proteinOffPct) <= 0.15, `${Math.round(fit.nutrition.exact.protein)} g`);
const rice = fitPortions([
  { ingredientId: 'beef_mince_5', grams: 200, role: 'protein' },
  { ingredientId: 'white_rice', grams: 100, role: 'carb' },
  { ingredientId: 'red_pepper', grams: 150, role: 'fixed' },
  { ingredientId: 'avocado', grams: 80, role: 'fixed' },
  { ingredientId: 'ghee', grams: 10, role: 'fixed' },
], { kcal: 1170, protein: 70 });
check('beef + rice reaches 1170 kcal', rice.ok, `${Math.round(rice.nutrition.exact.kcal)} kcal, ${Math.round(rice.nutrition.exact.protein)} g P`);
check('beef + rice protein within ±15%', Math.abs(rice.proteinOffPct) <= 0.15);
check('fit grams rounded to 5', fit.items.every((i) => i.grams % 5 === 0));
check('fit keeps quantities in range', fit.items.every((i) => i.grams >= INGREDIENT_BY_ID.get(i.ingredientId)!.minG && i.grams <= INGREDIENT_BY_ID.get(i.ingredientId)!.maxG));
check('fixed ingredients untouched', fit.items.find((i) => i.ingredientId === 'butter')!.grams === 10);
check('original order kept', fit.items.map((i) => i.ingredientId).join() === proposed.map((i) => i.ingredientId).join());

const small = fitPortions(proposed, { kcal: 450, protein: 35 });
check('small meal also fits', small.ok, `${Math.round(small.nutrition.exact.kcal)} kcal`);

// Eggs-only breakfast (no carb group): scales the eggs for calories.
const eggs = fitPortions([{ ingredientId: 'eggs', grams: 150, role: 'protein' }, { ingredientId: 'avocado', grams: 60, role: 'fixed' }, { ingredientId: 'butter', grams: 5, role: 'fixed' }], { kcal: 400, protein: 25 });
check('protein-only recipe fits calories', eggs.ok, `${Math.round(eggs.nutrition.exact.kcal)} kcal`);

// Impossible target: reports it instead of inventing quantities.
const tooBig = fitPortions([{ ingredientId: 'cod', grams: 150, role: 'protein' }, { ingredientId: 'spinach', grams: 50, role: 'fixed' }], { kcal: 1500, protein: 60 });
check('impossible target flagged not faked', !tooBig.ok && tooBig.items[0].grams <= 400 && tooBig.notes.length > 0, tooBig.notes.join('; '));
check('tolerance is ±7.5%', KCAL_TOLERANCE === 0.075);

// ── Gamma instructions: no empty lists for an eggs-only (no meat or fish) client ──
{
  const t = calculateTargets({ ...base, mealsPerDay: 2 });
  const rules = { excludedTags: ['meat' as const, 'seafood' as const, 'dairy' as const], excludedIngredientIds: [], excludedTerms: [], avoidDishStyles: [], preferredIngredientIds: [], exclusionNote: 'All your meals are meat-free, as requested.', unclear: [] };
  const mk = (slot: 'lunch' | 'dinner', name: string): Recipe => {
    const fit = fitPortions([{ ingredientId: 'eggs', grams: 200, role: 'protein' }, { ingredientId: 'potatoes', grams: 300, role: 'carb' }], t.meals.find((m) => m.slot === slot)!);
    return { slot, name, method: 'Cook.', photoQuery: '', mainProteinId: 'eggs', mainCarbId: 'potatoes', fit };
  };
  const recipes = [1, 2, 3, 4].flatMap((n) => [mk('lunch', `Egg lunch ${n}`), mk('dinner', `Egg dinner ${n}`)]);
  const input = { fullName: 'Test Client', firstName: 'Test', targets: t, rules, recipes, photos: new Map<string, string | null>() };
  const { prompt } = buildGammaPrompt(input);
  check('eggs-only: protein box lists eggs', /Box "Protein": "Eggs/.test(prompt), prompt.match(/Box "Protein": "[^"]*"/)?.[0]);
  check('eggs-only: no meat in protein box', !/Box "Protein": "[^"]*(steak|mince|Chicken|Fish)/.test(prompt));
  check('eggs-only: food priorities not empty', !/Choose\s+with/.test(prompt));
  check('cover heading locked', prompt.includes(COVER_HEADING));
  const targetBlockers = validatePlan(input).filter((i) => i.level === 'blocker' && /maintenance|Macros|rounded/.test(i.message));
  check('validation accepts the current deficit', targetBlockers.length === 0, JSON.stringify(targetBlockers));
  check('eggs-only prompt passes pre-flight', checkGammaPrompt(prompt, input).length === 0, checkGammaPrompt(prompt, input).join('; '));
}

// ── Dinner is only "larger" when the numbers say so ──
{
  const evening = calculateTargets({ ...base, mealsPerDay: 2 });
  check('dinner has most calories → "larger"', mealLine('dinner', evening.meals).startsWith('A larger meal'));
  const swapped = evening.meals.map((x, i, all) => ({ ...x, kcal: all[all.length - 1 - i].kcal }));
  check('lunch has more calories → dinner not "larger"', swapped[0].kcal > swapped[1].kcal && !/larger/.test(mealLine('dinner', swapped)));
  check('same calories → dinner not "larger"', !/larger/.test(mealLine('dinner', evening.meals.map((x) => ({ ...x, kcal: 800 })))));
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
