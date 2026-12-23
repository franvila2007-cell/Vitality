// The shape of a client's plan page, shared by the server and the browser.
import type { RecipeStep } from '@/lib/mealPlan/steps';
import type { MealSlot } from '@/lib/mealPlan/targets';

export const EATING_OUT = 'out';
export const TRAINING_TIMES = ['morning', 'midday', 'evening', 'rest'] as const;
export type TrainingTime = (typeof TRAINING_TIMES)[number];

export type PlanMacros = { kcal: number; protein: number; carbs: number; fat: number };
export type ClientRecipe = PlanMacros & {
  key: string;
  slot: MealSlot;
  name: string;
  photo: string | null;
  /** Why this dish is in their plan, from what they told us they like. Never about health or food rules. */
  why: string | null;
  /** grams is null for a pinch of something */
  ingredients: { name: string; grams: number | null }[];
  steps: RecipeStep[];
};
export type ClientMeal = { slot: MealSlot; /** a recipe key, or 'out' */ choice: string; eaten: boolean };
export type ClientDay = { date: string; meals: ClientMeal[] };
export type ClientPlan = {
  firstName: string;
  /** Up to three foods they told us they enjoy that the plan is built on */
  likes: string[];
  /** When they said they usually train */
  usualTraining: Exclude<TrainingTime, 'rest'> | null;
  today: string;
  slots: { slot: MealSlot; label: string; /** set aside when eating out */ kcal: number }[];
  recipes: ClientRecipe[];
  /** This week and next, Monday to Sunday */
  days: ClientDay[];
  training: TrainingTime | null;
};

/** Totals for a day's chosen meals. Eating out counts its set-aside calories only. */
export function dayTotals(plan: Pick<ClientPlan, 'recipes' | 'slots'>, meals: ClientMeal[]): PlanMacros {
  const t: PlanMacros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const m of meals) {
    if (m.choice === EATING_OUT) { t.kcal += plan.slots.find((s) => s.slot === m.slot)!.kcal; continue; }
    const r = plan.recipes.find((x) => x.key === m.choice)!;
    t.kcal += r.kcal; t.protein += r.protein; t.carbs += r.carbs; t.fat += r.fat;
  }
  return t;
}
