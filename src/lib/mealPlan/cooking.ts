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

/** The foods that make the dish: seasoning, sauces and the fat it's cooked in don't count. */
const COOKED_IN = ['butter', 'ghee', 'beef_tallow'];
export const mainFoods = (r: Pick<Recipe, 'fit'>) => r.fit.items.filter((i) => {
  const c = INGREDIENT_BY_ID.get(i.ingredientId)?.category;
  return c !== 'flavour' && !COOKED_IN.includes(i.ingredientId) && !i.ingredientId.endsWith('_oil');
}).length;

/** Why a recipe is more work than they asked for, or an empty list. */
export function cookingProblems(r: Recipe, level: Cooking): string[] {
  const max = COOKING[level];
  const out: string[] = [];
  if (mainFoods(r) > max.foods) out.push(`"${r.name}" has ${mainFoods(r)} main foods; ${max.label} allows ${max.foods}.`);
  if ((r.steps?.length ?? 0) > max.steps) out.push(`"${r.name}" has ${r.steps!.length} steps; ${max.label} allows ${max.steps}.`);
  const minutes = (r.steps ?? []).reduce((s, x) => s + Math.max(0, ...minutesStated(x.text)), 0);
  if (minutes > max.minutes) out.push(`"${r.name}" adds up to ${minutes} minutes; ${max.label} allows ${max.minutes}.`);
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
