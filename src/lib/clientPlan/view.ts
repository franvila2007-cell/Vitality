// What the private plan page is allowed to know. Built field by field, so
// nothing else in the saved plan (surname, email, weight, height, medical
// answers, allergies, coach flags) can reach the browser. Pure.
import { createHash } from 'node:crypto';
import { planBrand } from '@/lib/mealPlan/brands';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import type { Recipe } from '@/lib/mealPlan/recipes';
import { stepsOf } from '@/lib/mealPlan/steps';
import { EATING_OUT, TRAINING_TIMES, type ClientMeal, type ClientPlan, type ClientRecipe, type TrainingTime } from './plan';
import { fillWeek, plusDays, weekday, weekOf } from './week';

export type SavedMeal = { day: string; slot: string; choice: string | null; choice_plan_id: string | null; eaten: boolean };

/**
 * A recipe's id on the client page: its meal and exact ingredients. Fixing a
 * recipe's name or method keeps the client's swaps; a new recipe gets a new id.
 */
export function recipeKeys(recipes: Recipe[]): string[] {
  const seen = new Map<string, number>();
  return recipes.map((r) => {
    const base = createHash('sha256').update(`${r.slot}|${r.fit.items.map((i) => `${i.ingredientId}:${i.grams}`).join(',')}`).digest('hex').slice(0, 12);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  });
}

export function buildClientPlan(p: { planId: string; state: PlanState; source: string; saved: SavedMeal[]; training: string | null; today: string }): ClientPlan {
  const { state, today } = p;
  const keys = recipeKeys(state.recipes!);
  const recipes: ClientRecipe[] = state.recipes!.map((r, i) => {
    const d = r.fit.nutrition.display;
    return {
      key: keys[i], slot: r.slot, name: r.name,
      photo: state.photos?.[r.name]?.url ?? null,
      kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat,
      ingredients: r.fit.nutrition.items.map((it) => ({ name: it.name, grams: it.grams < 5 ? null : it.grams })),
      steps: stepsOf(r),
    };
  });
  const slots = state.targets!.meals.map((m) => ({ slot: m.slot, label: m.label, kcal: m.kcal }));
  const week = fillWeek(slots.map((s) => state.recipes!.flatMap((r, i) => (r.slot === s.slot ? [{ key: keys[i], mainProteinId: r.mainProteinId }] : []))));
  const saved = new Map(p.saved.map((s) => [`${s.day}|${s.slot}`, s]));

  const days = [...weekOf(today), ...weekOf(plusDays(today, 7))].map((date) => ({
    date,
    meals: slots.map((s, i): ClientMeal => {
      const row = saved.get(`${date}|${s.slot}`);
      // After a rebuild the old plan's recipes are gone: a swap only counts if it
      // was made on this plan and still points at one of its recipes. Eating out
      // and eaten ticks don't depend on the recipe, so they stay.
      const swapOk = row?.choice === EATING_OUT || (row?.choice_plan_id === p.planId && recipes.some((r) => r.key === row.choice && r.slot === s.slot));
      return { slot: s.slot, choice: swapOk ? row!.choice! : week[i][weekday(date)], eaten: row?.eaten ?? false };
    }),
  }));

  return {
    firstName: state.intake!.firstName,
    brand: planBrand(p.source),
    today, slots, recipes, days,
    training: (TRAINING_TIMES as readonly string[]).includes(p.training ?? '') ? (p.training as TrainingTime) : null,
  };
}
