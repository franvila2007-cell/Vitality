// The shape of a client's plan page, shared by the server and the browser.
import type { IngredientCategory } from '@/lib/mealPlan/ingredientTypes';
import type { Cooking, CookTime } from '@/lib/mealPlan/cooking';
import type { RecipeStep } from '@/lib/mealPlan/steps';
import type { MealSlot } from '@/lib/mealPlan/targets';
import type { Level } from './budget';
import type { OtherSize } from './charge';
import type { Band } from './foodCosts';
import type { Had, HadItem, PastDay } from './log';
import type { Progress } from './progress';
import type { Paid } from './spend';
import type { Routine, Session } from './training';
import type { ClientShop } from './shopping';

export const EATING_OUT = 'out';
export const TRAINING_TIMES = ['morning', 'midday', 'evening', 'rest'] as const;
export type TrainingTime = (typeof TRAINING_TIMES)[number];

export const RATINGS = ['love', 'no'] as const;
/** They love it, or it's not for them */
export type Rating = (typeof RATINGS)[number];

export type PlanMacros = { kcal: number; protein: number; carbs: number; fat: number };
export type ClientRecipe = PlanMacros & {
  key: string;
  slot: MealSlot;
  name: string;
  photo: string | null;
  /** The photo shows a similar dish, not this one: always said next to it */
  similar: boolean;
  /** Start to plate. Only for recipes that were written with a total time. */
  minutes: number | null;
  /** Why this dish is in their plan, from what they told us they like. Never about health or food rules. */
  why: string | null;
  /** grams is null for a pinch of something */
  ingredients: { id: string; /** the food in My kitchen this is */ food: string; name: string; group: IngredientCategory; grams: number | null; /** what it usually costs next to other foods, never a price */ cost: Band }[];
  steps: RecipeStep[];
  /** What they thought of it */
  rating: Rating | null;
  /** Made from their own kitchen: the day, and the foods they still need. Null for the plan's own recipes. */
  kitchen: { made: string; toBuy: string[]; /** not at home, but on their shopping list when it was written */ listed: string[]; /** one of the newest options for its meal */ latest: boolean; /** still looking for its photo */ looking: boolean } | null;
};

export const GROUPS: Record<IngredientCategory, string> = {
  protein: 'Meat, fish and eggs', dairy: 'Yoghurt, cheese and milk', carb: 'Potatoes, rice and grains', veg: 'Vegetables', fruit: 'Fruit', fat: 'Oils, nuts and seeds', flavour: 'Flavour',
};
export type Food = { key: string; name: string; group: IngredientCategory; /** shown before "More" */ common: boolean; /** enough protein to build a meal on */ protein: boolean };
/** Fewer than this isn't enough to cook with. */
export const KITCHEN_MIN_FOODS = 5;
export type Kitchen = {
  /** Every food this client may have, to pick from */
  foods: Food[];
  /** Food keys: always at home, and the ones among them they love */
  have: string[];
  love: string[];
  /** The day they last changed it; null when nothing is saved yet (then love holds what their form said they enjoy) */
  updated: string | null;
  /** Recipes being written right now, or the last try that didn't work out */
  making: MealSlot[];
  failed: MealSlot[];
  /** How much they like to cook */
  cooking: Cooking;
  /** How long they have to cook */
  time: CookTime;
  /** How many more times they can ask today, one meal at a time */
  left: number;
};
/** Enough at home to write good recipes from. */
export const canMake = (k: Kitchen) => k.have.length >= KITCHEN_MIN_FOODS && k.foods.some((f) => f.protein && k.have.includes(f.key));
export type ClientMeal = {
  slot: MealSlot;
  /** a recipe key, or 'out' */
  choice: string;
  /** Eaten as planned */
  eaten: boolean;
  /** What they had instead. kcal is a rough guess. Never set together with eaten. */
  other: { size: OtherSize; note: string | null; kcal: number } | null;
  /** What it was and what it came to, saved when it was logged */
  had: Had | null;
  /** What they'll order, when eating out */
  order: string | null;
};
export type ClientDay = { date: string; meals: ClientMeal[]; /** snacks and drinks */ extra: Had | null; /** glasses of water */ water: number };
/** Somewhere to eat, with only the orders this client may have. Numbers are a rough guess. */
export type OutOrder = PlanMacros & { key: string; name: string; /** a tip for ordering it */ ask: string; breakfast: boolean };
export type OutPlace = { key: string; name: string; orders: OutOrder[] };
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
  kitchen: Kitchen;
  /** Where they shop and what they like to spend. town is null until they tell us; budget then holds what their form said. */
  area: { town: string | null; budget: Level | null; /** euro a week, when they typed an amount */ euro: number | null };
  /** Shops with prices for this plan's foods. Empty until a shop is switched on. */
  shops: ClientShop[];
  shopId: string | null;
  /** In the basket already, as "Monday|ingredient id" */
  bought: string[];
  /** What they typed that they paid, this week and the last ones */
  paid: Paid;
  progress: Progress;
  out: OutPlace[];
  /** Training of the last weeks, oldest first */
  sessions: Session[];
  /** Workouts they saved to do again */
  routines: Routine[];
  /** Days before this week, oldest first */
  history: PastDay[];
  /** Foods tracked before this week, newest first */
  usuals: HadItem[];
};

/** What a planned meal comes to: its recipe, or what's set aside for eating out. */
export const plannedKcal = (plan: Pick<ClientPlan, 'recipes' | 'slots' | 'out'>, m: Pick<ClientMeal, 'slot' | 'choice' | 'order'>) =>
  (m.choice === EATING_OUT ? plan.out.flatMap((p) => p.orders).find((o) => o.key === m.order) : plan.recipes.find((r) => r.key === m.choice))?.kcal ?? plan.slots.find((s) => s.slot === m.slot)!.kcal;

/** Totals for a day's chosen meals. Eating out counts what they'll order, or its set-aside calories only. */
export function dayTotals(plan: Pick<ClientPlan, 'recipes' | 'slots' | 'out'>, meals: ClientMeal[]): PlanMacros {
  const t: PlanMacros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const m of meals) {
    const order = m.choice === EATING_OUT && plan.out.flatMap((p) => p.orders).find((o) => o.key === m.order);
    if (m.choice === EATING_OUT && !order) { t.kcal += plan.slots.find((s) => s.slot === m.slot)!.kcal; continue; }
    const r = order || plan.recipes.find((x) => x.key === m.choice)!;
    t.kcal += r.kcal; t.protein += r.protein; t.carbs += r.carbs; t.fat += r.fat;
  }
  return t;
}
