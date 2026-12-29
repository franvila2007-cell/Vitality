// Meal prep: what to cook ahead for the next two days, what to chop, and what's
// better made fresh. Worked out from the meals already on their days. No screen
// or database in here.
import { answered } from './charge';
import type { ClientMeal, ClientPlan, ClientRecipe } from './plan';
import type { RecipeStep } from '@/lib/mealPlan/steps';
import { plusDays } from './week';

export type PrepMeal = { day: string; slot: ClientMeal['slot']; recipe: ClientRecipe };
export type Prep = {
  /** Cook now, box, reheat. A dish on two days is cooked once. */
  ahead: { recipe: ClientRecipe; meals: PrepMeal[] }[];
  chop: { id: string; name: string; grams: number; meals: PrepMeal[] }[];
  fresh: PrepMeal[];
  /** Can be made in double now: tomorrow's dish, and the same meal the day after that it could also be */
  twice: { from: PrepMeal; day: string }[];
};

const RICE = ['white_rice', 'brown_rice'];
/** Main foods that are still good a day or two later. Fish, eggs and steak are best fresh. */
const KEEPS = ['chicken_breast', 'chicken_thigh', 'chicken_drumstick', 'turkey_mince', 'beef_mince_5', 'beef_mince_10', 'pork_tenderloin', 'lamb_leg', 'rabbit'];
const BEANS = ['chickpeas', 'kidney_beans', 'black_beans', 'red_lentils'];
const CHOP = ['red_pepper', 'green_pepper', 'courgette', 'carrots', 'broccoli', 'green_beans', 'onion', 'asparagus', 'mushrooms', 'cauliflower', 'cabbage', 'celery', 'butternut_squash', 'pumpkin'];

/** How many days a cooked dish keeps: 48 hours at most, one day with rice in it, 0 when it's better fresh. */
export function keepsDays(r: ClientRecipe): number {
  const ids = r.ingredients.filter((i) => i.grams !== null).map((i) => i.id);
  const main = r.ingredients.filter((i) => i.group === 'protein' && i.grams !== null).map((i) => i.id);
  const overnight = ids.includes('oats') && !main.length && ids.some((i) => i.startsWith('greek_yoghurt') || i.startsWith('milk') || i === 'kefir');
  const cooked = main.length ? main.every((id) => KEEPS.includes(id)) : ids.some((id) => BEANS.includes(id));
  if (!overnight && !cooked) return 0;
  return ids.some((id) => RICE.includes(id)) ? 1 : 2;
}

/** Tomorrow, or tomorrow and the day after. Cooked today, both are inside 48 hours. */
export function prepFor(plan: ClientPlan, span: 1 | 2 = 2): Prep {
  const days = [1, 2].slice(0, span).map((n) => plan.days.find((d) => d.date === plusDays(plan.today, n))).filter((d) => !!d);
  const meals = days.flatMap((d) => d.meals.flatMap((m): PrepMeal[] => {
    const recipe = plan.recipes.find((r) => r.key === m.choice);
    return recipe && !answered(m) ? [{ day: d.date, slot: m.slot, recipe }] : [];
  }));
  const inTime = (m: PrepMeal) => m.day <= plusDays(plan.today, keepsDays(m.recipe));
  const box = meals.filter(inTime);
  const fresh = meals.filter((m) => !inTime(m));
  const ahead = [...new Set(box.map((m) => m.recipe.key))].map((key) => { const mine = box.filter((m) => m.recipe.key === key); return { recipe: mine[0].recipe, meals: mine }; });
  const chop = CHOP.flatMap((id) => {
    const mine = fresh.filter((m) => m.recipe.ingredients.some((i) => i.id === id && i.grams !== null));
    const one = mine[0]?.recipe.ingredients.find((i) => i.id === id);
    return one ? [{ id, name: one.name, grams: mine.reduce((s, m) => s + m.recipe.ingredients.find((i) => i.id === id)!.grams!, 0), meals: mine }] : [];
  });
  const [tomorrow, after] = days;
  const twice = !after ? [] : box.filter((m) => m.day === tomorrow.date && keepsDays(m.recipe) > 1).flatMap((from) => {
    const later = after.meals.find((x) => x.slot === from.slot);
    return later && !answered(later) && later.choice !== from.recipe.key ? [{ from, day: after.date }] : [];
  });
  return { ahead, chop, fresh, twice };
}

/** Everything to take out first: what the dishes and the chopping need together, for this many people. Seasonings come last, without an amount. */
export function getOut(prep: Prep, people = 1): { id: string; name: string; grams: number | null }[] {
  const all = new Map<string, { id: string; name: string; grams: number | null }>();
  const add = (i: { id: string; name: string; grams: number | null }, times: number) => {
    const at = all.get(i.id);
    all.set(i.id, { id: i.id, name: i.name, grams: i.grams === null ? at?.grams ?? null : (at?.grams ?? 0) + i.grams * times });
  };
  for (const a of prep.ahead) for (const i of a.recipe.ingredients) add(i, a.meals.length * people);
  for (const c of prep.chop) add(c, people);
  return [...all.values()].sort((a, b) => Number(a.grams === null) - Number(b.grams === null));
}

export type PrepJob =
  | { kind: 'out' }
  | { kind: 'step'; recipe: ClientRecipe; portions: number; step: number; of: number; text: string; minutes: number | null }
  | { kind: 'chop'; id: string; name: string; grams: number; /** something is cooking by itself meanwhile */ meanwhile: boolean }
  | { kind: 'box' };
/** Cooks by itself for a while, so there's time to chop */
const handsOff = (s: RecipeStep) => (s.minutes ?? 0) >= 10 && /oven|roast|bake|simmer|boil|cover/i.test(s.text);

/** The whole session, one job at a time: the dish with the longest cooking first, and the chopping while it cooks. Only times the recipes give. */
export function prepJobs(prep: Prep, people = 1): PrepJob[] {
  const longest = (r: ClientRecipe) => Math.max(0, ...r.steps.map((s) => s.minutes ?? 0));
  const dishes = prep.ahead.toSorted((a, b) => longest(b.recipe) - longest(a.recipe));
  const chop = (meanwhile: boolean): PrepJob[] => prep.chop.map((c) => ({ kind: 'chop', id: c.id, name: c.name, grams: c.grams * people, meanwhile }));
  const jobs: PrepJob[] = [];
  let chopped = false;
  for (const { recipe, meals } of dishes) recipe.steps.forEach((s, i) => {
    jobs.push({ kind: 'step', recipe, portions: meals.length * people, step: i, of: recipe.steps.length, text: s.text, minutes: s.minutes });
    if (!chopped && handsOff(s)) { jobs.push(...chop(true)); chopped = true; }
  });
  if (!chopped) jobs.push(...chop(false));
  return jobs.length ? [{ kind: 'out' }, ...jobs, ...(dishes.length ? [{ kind: 'box' } as const] : [])] : [];
}
/** What to write on each box, for boxes filled today. */
export const boxLabels = (plan: ClientPlan, prep: Prep, people = 1) =>
  prep.ahead.flatMap((a) => a.meals.map((m) => ({ key: `${m.day}${m.slot}`, name: a.recipe.name, day: m.day, slot: m.slot, boxes: people, eatBy: plusDays(plan.today, keepsDays(a.recipe)) })));
