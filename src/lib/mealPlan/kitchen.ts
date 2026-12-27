// "My kitchen": recipes for one meal, written around the foods a Vitality
// client says they always have at home. Same rules, portion fitter and USDA
// numbers as their plan. Whatever the model writes, a recipe is only kept when
// code has checked it against the client's food rules, so a mistake can't reach
// the plate. Server-only.
import { kitchenIngredients, type Intake } from './intake';
import { askClaude, type ClaudeUsage } from './claude';
import { ALWAYS_HOME } from './kitchenFoods';
import { INGREDIENT_BY_ID } from './nutrition';
import { personalBrief, recipeSchema, systemFor, toRecipe, type Recipe } from './recipes';
import type { MealTarget } from './targets';
import { foodRuleIssues, qualityIssues } from './validate';

export const KITCHEN_RECIPES = 3;
/** Foods a recipe may add that they don't have. Never its main protein. */
export const MAX_TO_BUY = 2;
export type KitchenAsk = {
  intake: Intake; meal: MealTarget;
  /** ingredient ids they always have, and the ones among them they love */
  have: string[]; love: string[];
  /** dishes they already have, so they get something new */
  avoid: string[];
  /** what suits their food budget, and the foods that usually cost the most. Left out when any budget is fine. */
  budget?: { level: 'low' | 'medium'; costly: string[] };
};

export const toBuy = (r: Pick<Recipe, 'fit'>, have: string[]) =>
  r.fit.items.map((i) => i.ingredientId).filter((id) => !have.includes(id) && !ALWAYS_HOME.includes(id));

/** Why a recipe can't be used, or an empty list. */
export function kitchenProblems(r: Recipe, { intake, meal, have, budget }: Pick<KitchenAsk, 'intake' | 'meal' | 'have' | 'budget'>): string[] {
  const allowed = new Set(kitchenIngredients(intake.rules).map((i) => i.id));
  const problems = [...foodRuleIssues(r, intake.rules, allowed), ...qualityIssues(r, meal)].map((i) => i.message);
  const extra = toBuy(r, have);
  if (extra.length > MAX_TO_BUY) problems.push(`"${r.name}" needs ${extra.length} foods they don't have (${extra.join(', ')}); the most is ${MAX_TO_BUY}.`);
  const dear = budget ? extra.filter((id) => budget.costly.includes(id)) : [];
  if (dear.length) problems.push(`"${r.name}" asks them to buy ${dear.join(', ')}, which costs too much for their budget.`);
  if (extra.includes(r.mainProteinId)) problems.push(`"${r.name}" is built on ${r.mainProteinId}, which they don't have.`);
  return problems;
}

/** The exact words sent to the model. Exported so they can be tested without calling it. */
export function kitchenPrompt({ intake, meal, have, love, avoid, budget }: KitchenAsk) {
  const foods = kitchenIngredients(intake.rules);
  const line = (id: string) => { const i = INGREDIENT_BY_ID.get(id)!; return `${i.id}: ${i.name} (${i.category}, ${i.state}, ${i.minG}–${i.maxG} g)`; };
  const others = foods.filter((i) => !have.includes(i.id) && !ALWAYS_HOME.includes(i.id));
  const personal = intake.personal ? { ...intake.personal, dishes: [] } : { brief: [], dishes: [], usualTraining: null };
  const prompt = [
    `This client has told us which foods they always have at home. Write ${KITCHEN_RECIPES + 1} ${meal.slot} recipes they can cook from that kitchen tonight, each about ${meal.kcal} kcal and ${meal.protein} g protein.`,
    '',
    'How this differs from writing a full plan:',
    '- Cook from what they have. Every main protein and main carbohydrate must come from the "At home" list.',
    `- A recipe may add at most ${MAX_TO_BUY} foods from the "Could buy" list, and only when they truly lift the dish. Most recipes should add none.`,
    '- The limits on pasta, bread, oats and other grains are for a whole plan. Here, use any food they have at home.',
    '- If they have none of the cooking fats, bake, grill, poach, steam or boil instead.',
    '- Lean on the foods they love. Give each recipe a different main protein where they have more than one, and otherwise a different way of cooking it.',
    ...(budget ? [budget.level === 'low'
      ? '- They want to keep the food bill low. Build at least two recipes on the cheaper foods they have, such as eggs, beans, tinned fish or chicken thighs, and add nothing to buy unless the dish needs it. The food should still feel generous.'
      : '- They have an average food budget. Keep expensive foods to one recipe at most.'] : []),
    '- They live in Malta: simple Maltese and Mediterranean home cooking suits well, unless it is a style they avoid.',
    '',
    'At home:', ...have.map(line), ...ALWAYS_HOME.map(line),
    '',
    `Loved most: ${love.length ? love.join(', ') : 'nothing marked'}`,
    `Dishes they already have, so write something different: ${avoid.join('; ') || 'none'}`,
    `Avoid these dish styles: ${intake.rules.avoidDishStyles.join(', ') || 'none'}`,
    `Words that must not appear in any dish name or method: ${intake.rules.excludedTerms.join(', ') || 'none'}`,
    `Cooking time available: ${intake.cookingTime || 'not given'}`,
    '',
    ...personalBrief({ ...intake, personal }),
    'Could buy:', ...others.filter((i) => !budget?.costly.includes(i.id)).map((i) => line(i.id)),
  ].join('\n');
  // Costly foods stay in the schema: using one drops that recipe in kitchenProblems, not the whole answer.
  const ids = [...have, ...ALWAYS_HOME, ...others.map((i) => i.id)] as [string, ...string[]];
  return { system: systemFor({ personal }), prompt, schema: recipeSchema(ids, [meal.slot], personal) };
}

/** Up to three recipes that pass every check. Tries once more, saying what was wrong, when fewer than two do. */
export async function kitchenRecipes(ask: KitchenAsk): Promise<{ recipes: Recipe[]; usage: ClaudeUsage[] }> {
  const { system, prompt, schema } = kitchenPrompt(ask);
  const recipes: Recipe[] = [];
  const problems: string[] = [];
  const usage: ClaudeUsage[] = [];
  for (let attempt = 0; attempt < 2 && recipes.length < 2; attempt++) {
    const again = problems.length ? `\n\nA first try had these problems. Write new recipes without them:\n${problems.map((p) => `- ${p}`).join('\n')}` : '';
    const answer = await askClaude({ system, prompt: prompt + again, schema, effort: 'medium', maxTokens: 16000 });
    usage.push(answer.usage);
    for (const p of answer.data.recipes) {
      const r = toRecipe(p, ask.meal);
      const wrong = kitchenProblems(r, ask);
      const twice = [...ask.avoid, ...recipes.map((x) => x.name)].some((n) => n.toLowerCase() === r.name.toLowerCase());
      if (wrong.length) problems.push(...wrong);
      else if (!twice && recipes.length < KITCHEN_RECIPES) recipes.push(r);
    }
  }
  return { recipes, usage };
}
