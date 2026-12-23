// What the private plan page is allowed to know. Built field by field, so
// nothing else in the saved plan (surname, email, weight, height, medical
// answers, allergies, coach flags) can reach the browser. Pure.
import { createHash } from 'node:crypto';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import type { Recipe } from '@/lib/mealPlan/recipes';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';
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

/** A food the way a person says it, not the way a kitchen scale needs it: "white rice (dry)" → "rice", "plain 0% Greek yoghurt" → "Greek yoghurt", "cod fillet" → "cod". */
export const plain = (name: string) => name
  .replace(/\s*\([^)]*\)/g, '').split(',')[0]
  .replace(/\b(plain|boneless|skinless|peeled|tinned|frozen|fresh|ground|lean|soft|pure|extra virgin|(full|low|part)-(fat|skim)|semi-skimmed|rolled|white(?= rice)|in (water|olive oil))\b/gi, '')
  .replace(/\d+([–-]\d+)?%( fat)?/g, '').replace(/ fillets?$/, '')
  .replace(/\s+/g, ' ').trim();

/** The foods they like in a recipe, the main ones first. */
function likedIn(r: Recipe, liked: Set<string>): string[] {
  const rank = (id: string) => (id === r.mainProteinId ? 0 : id === r.mainCarbId ? 1 : 2);
  return r.fit.items.map((i) => i.ingredientId).filter((id) => liked.has(id)).sort((a, b) => rank(a) - rank(b));
}

export function buildClientPlan(p: { planId: string; state: PlanState; saved: SavedMeal[]; training: string | null; today: string }): ClientPlan {
  const { state, today } = p;
  const keys = recipeKeys(state.recipes!);
  // Only Vitality's own form asks what they enjoy in a way we can repeat back to them.
  const personal = state.intake!.personal;
  const liked = new Set(personal ? state.intake!.rules.preferredIngredientIds : []);
  const nameOf = (id: string) => plain(INGREDIENT_BY_ID.get(id)!.name);
  const why = (r: Recipe) => {
    if (r.basedOn) return `Your ${r.basedOn}, made to fit your plan.`;
    // The protein they like, then a liked food the dish is named after (smoked salmon for someone who likes salmon), then the rest.
    const inDish = likedIn(r, liked);
    const inName = [...liked].find((id) => id !== r.mainCarbId && r.name.toLowerCase().includes(nameOf(id).toLowerCase()));
    const food = inDish[0] === r.mainProteinId ? inDish[0] : (inName ?? inDish[0]);
    return food ? `Picked because you like ${nameOf(food)}.` : null;
  };
  const uses = new Map<string, number>();
  // Counted by everyday name, so three kinds of Greek yoghurt are one food. What the dish is built on counts most.
  for (const r of state.recipes!) new Set(likedIn(r, liked).map((id) => (id === r.mainProteinId ? `3${nameOf(id)}` : `1${nameOf(id)}`))).forEach((x) => uses.set(x.slice(1), (uses.get(x.slice(1)) ?? 0) + Number(x[0])));
  const likes = [...uses].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);

  const recipes: ClientRecipe[] = state.recipes!.map((r, i) => {
    const d = r.fit.nutrition.display;
    return {
      key: keys[i], slot: r.slot, name: r.name,
      photo: state.photos?.[r.name]?.url ?? null,
      why: why(r),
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
    likes,
    usualTraining: personal?.usualTraining ?? null,
    today, slots, recipes, days,
    training: (TRAINING_TIMES as readonly string[]).includes(p.training ?? '') ? (p.training as TrainingTime) : null,
  };
}
