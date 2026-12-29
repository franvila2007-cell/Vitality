// How much a client likes to cook, from basic to chef. It changes how much goes
// into a dish, never their calories, protein or food rules. The limits are
// checked by code on every recipe. Pure, safe in the browser.
import { INGREDIENT_BY_ID } from './nutrition';
import type { Recipe } from './recipes';
import { minutesStated } from './steps';

export const COOKING = {
  basic: { label: 'Basic', about: 'Up to 3 foods. Hardly any cooking.', foods: 3, steps: 3, minutes: 20, write: 'BASIC. The simplest version of the dish: 2 or 3 main foods and almost no cooking, like eggs on toast. One pan or none.' },
  easy: { label: 'Easy', about: 'Up to 4 foods. A short, simple recipe.', foods: 4, steps: 4, minutes: 30, write: 'EASY. 3 or 4 main foods, one or two pans, nothing technical, like eggs on toast with avocado.' },
  medium: { label: 'Medium', about: 'Up to 6 foods. More on the plate.', foods: 6, steps: 5, minutes: 45, write: 'MEDIUM. 4 to 6 main foods with more flavour, colour and texture, like eggs on toast with smoked salmon, avocado and lemon. Still everyday cooking.' },
  chef: { label: 'Chef', about: 'You love cooking. Make it special.', foods: 10, steps: 6, minutes: 90, write: 'CHEF. They love to cook. 5 to 9 main foods, a proper technique, a sauce, dressing or crust, and a plate that feels like a good restaurant.' },
} as const;
export type Cooking = keyof typeof COOKING;
export const COOKING_LEVELS = Object.keys(COOKING) as Cooking[];
export const isCooking = (v: unknown): v is Cooking => typeof v === 'string' && Object.hasOwn(COOKING, v);

// How long they have, start to plate. Every kitchen recipe says its own total, and code keeps it inside what they picked.
export const TIME = {
  quick: { label: '5–10 min', about: 'Something fast.', from: 5, to: 10 },
  half: { label: '20–30 min', about: 'A normal evening.', from: 15, to: 30 },
  hour: { label: '45 min–1 hr', about: 'Time to enjoy it.', from: 40, to: 60 },
} as const;
export type CookTime = keyof typeof TIME | 'any';
export const COOK_TIMES = ['quick', 'half', 'hour'] as const;
export const isCookTime = (v: unknown): v is CookTime => v === 'any' || (typeof v === 'string' && Object.hasOwn(TIME, v));
/** What the form already tells us, until they pick one on their page. */
export const timeFromForm = (cookingTime: string): CookTime => (/under 15/i.test(cookingTime) ? 'quick' : /15.30/.test(cookingTime) ? 'half' : 'any');
/** Can't be cooked from raw in ten minutes. */
const SLOW = new Set(['potatoes', 'sweet_potato', 'white_rice', 'brown_rice', 'pasta', 'wholewheat_pasta', 'quinoa', 'bulgur', 'red_lentils', 'chicken_drumstick', 'pork_loin_chop', 'pork_tenderloin', 'lamb_leg', 'rabbit', 'octopus', 'beetroot', 'butternut_squash', 'pumpkin', 'kohlrabi', 'artichokes', 'aubergine', 'cauliflower']);
export const inTime = (id: string, time: CookTime) => time !== 'quick' || !SLOW.has(id);

/** The foods that make the dish: seasoning, sauces and the fat it's cooked in don't count. */
const COOKED_IN = ['butter', 'ghee', 'beef_tallow'];
export const mainFoods = (r: Pick<Recipe, 'fit'>) => r.fit.items.filter((i) => {
  const c = INGREDIENT_BY_ID.get(i.ingredientId)?.category;
  return c !== 'flavour' && !COOKED_IN.includes(i.ingredientId) && !i.ingredientId.endsWith('_oil');
}).length;

/** Why a recipe is more work than they asked for, or an empty list. */
export function cookingProblems(r: Recipe, level: Cooking, time: CookTime = 'any'): string[] {
  const max = COOKING[level];
  const out: string[] = [];
  if (mainFoods(r) > max.foods) out.push(`"${r.name}" has ${mainFoods(r)} main foods; ${max.label} allows ${max.foods}.`);
  if ((r.steps?.length ?? 0) > max.steps) out.push(`"${r.name}" has ${r.steps!.length} steps; ${max.label} allows ${max.steps}.`);
  const stated = (r.steps ?? []).map((x) => Math.max(0, ...minutesStated(x.text)));
  if (time === 'any') {
    const minutes = stated.reduce((s, m) => s + m, 0);
    if (minutes > max.minutes) out.push(`"${r.name}" adds up to ${minutes} minutes; ${max.label} allows ${max.minutes}.`);
  } else {
    const { label, from, to } = TIME[time];
    if (!r.minutes || r.minutes < from || r.minutes > to) out.push(`"${r.name}" takes ${r.minutes ?? 'an unknown number of'} minutes in total; they have ${label}.`);
    const slow = r.fit.items.filter((i) => !inTime(i.ingredientId, time)).map((i) => i.ingredientId);
    if (slow.length) out.push(`"${r.name}" uses ${slow.join(', ')}, which can't be cooked from raw in ${label}.`);
  }
  // One step can never take longer than the whole dish.
  if (r.minutes && Math.max(0, ...stated) > r.minutes) out.push(`"${r.name}" says ${r.minutes} minutes in total, but one step alone takes ${Math.max(...stated)}.`);
  return out;
}

// The question on the Vitality form, and what older forms already tell us.
export const COOKING_OPTIONS = COOKING_LEVELS.map((l) => `${COOKING[l].label}: ${COOKING[l].about.replace(/^./, (c) => c.toLowerCase())}`);
export const cookingFromAnswer = (answer: string): Cooking | null => COOKING_LEVELS.find((l) => answer.startsWith(`${COOKING[l].label}:`)) ?? null;
export const COOKING_LINE = 'Cooking level they chose: ';

export function cookingFromForm(brief: string[], cookingTime: string): Cooking {
  const said = brief.find((l) => l.startsWith(COOKING_LINE))?.slice(COOKING_LINE.length).toLowerCase() ?? '';
  const chosen = COOKING_LEVELS.find((l) => said.startsWith(l));
  if (chosen) return chosen;
  const sure = brief.find((l) => l.startsWith('In the kitchen they are: ')) ?? '';
  const beginner = /a beginner|not very confident/.test(sure);
  if (/under 15/i.test(cookingTime)) return beginner ? 'basic' : 'easy';
  if (beginner) return 'easy';
  return /: very confident/.test(sure) && /30–60|1 hour/.test(cookingTime) ? 'chef' : 'medium';
}
