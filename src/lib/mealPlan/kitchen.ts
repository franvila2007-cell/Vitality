// "My kitchen": recipes for one meal, written around the foods a Vitality
// client says they always have at home. Same rules, portion fitter and USDA
// numbers as their plan. Whatever the model writes, a recipe is only kept when
// code has checked it against the client's food rules, so a mistake can't reach
// the plate. Server-only.
import { kitchenIngredients, type Intake } from './intake';
import { askClaude, type ClaudeUsage } from './claude';
import { COOKING, cookingProblems, type Cooking } from './cooking';
import { ALWAYS_HOME } from './kitchenFoods';
import { INGREDIENT_BY_ID } from './nutrition';
import { personalBrief, recipeSchema, systemFor, toRecipe, type Recipe } from './recipes';
import type { MealTarget } from './targets';
import { foodRuleIssues, qualityIssues } from './validate';

export const KITCHEN_RECIPES = 4;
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
  /** how much they like to cook */
  cooking: Cooking;
  /** on their shopping list already, so as good as at home */
  buying?: string[];
  /** the last options, when they asked for new ones */
  turnedDown?: string[];
  /** what their shop charges, in cents a gram, and the most this plate should cost when they gave a budget in euro */
  prices?: { shop: string; perGram: Record<string, number>; most: number | null };
};

export const toBuy = (r: Pick<Recipe, 'fit'>, have: string[]) =>
  r.fit.items.map((i) => i.ingredientId).filter((id) => !have.includes(id) && !ALWAYS_HOME.includes(id));

/** Why a recipe can't be used, or an empty list. */
export function kitchenProblems(r: Recipe, { intake, meal, have, budget, cooking, buying = [] }: Pick<KitchenAsk, 'intake' | 'meal' | 'have' | 'budget' | 'cooking' | 'buying'>): string[] {
  const allowed = new Set(kitchenIngredients(intake.rules).map((i) => i.id));
  const problems = [...foodRuleIssues(r, intake.rules, allowed), ...qualityIssues(r, meal)].map((i) => i.message);
  problems.push(...cookingProblems(r, cooking));
  const extra = toBuy(r, [...have, ...buying]);
  if (extra.length > MAX_TO_BUY) problems.push(`"${r.name}" needs ${extra.length} foods they don't have (${extra.join(', ')}); the most is ${MAX_TO_BUY}.`);
  const dear = budget ? extra.filter((id) => budget.costly.includes(id)) : [];
  if (dear.length) problems.push(`"${r.name}" asks them to buy ${dear.join(', ')}, which costs too much for their budget.`);
  if (extra.includes(r.mainProteinId)) problems.push(`"${r.name}" is built on ${r.mainProteinId}, which they don't have.`);
  // Lunch and dinner come with vegetables or fruit whenever there are any to cook with.
  const plants = (ids: string[]) => ids.filter((id) => ['veg', 'fruit'].includes(INGREDIENT_BY_ID.get(id)?.category ?? ''));
  const green = r.fit.items.filter((i) => plants([i.ingredientId]).length).reduce((s, i) => s + i.grams, 0);
  if (meal.slot !== 'breakfast' && green < 80 && plants([...have, ...buying]).length) problems.push(`"${r.name}" has ${green} g of vegetables or fruit; a ${meal.slot} needs 80 g or more.`);
  return problems;
}

/** Over what this plate should cost at their shop, said for the writer, or null. */
function tooDear(r: Recipe, prices: KitchenAsk['prices']): string | null {
  const cost = prices ? plateCents(r, prices.perGram) : null;
  return prices?.most && cost !== null && cost > prices.most ? `"${r.name}" costs about €${(cost / 100).toFixed(2)} a plate; their budget allows about €${(prices.most / 100).toFixed(2)}.` : null;
}

/** What a plate costs, or null while any weighed food in it has no price. */
function plateCents(r: Pick<Recipe, 'fit'>, perGram: Record<string, number>): number | null {
  const weighed = r.fit.items.filter((i) => i.grams >= 5);
  return weighed.every((i) => perGram[i.ingredientId]) ? weighed.reduce((s, i) => s + perGram[i.ingredientId] * i.grams, 0) : null;
}

/** The exact words sent to the model. Exported so they can be tested without calling it. */
export function kitchenPrompt({ intake, meal, have, love, avoid, budget, cooking, buying = [], turnedDown = [], prices }: KitchenAsk) {
  const foods = kitchenIngredients(intake.rules);
  const price = (id: string) => (prices?.perGram[id] ? `, €${(prices.perGram[id] * 10).toFixed(2)} a kg` : '');
  const line = (id: string) => { const i = INGREDIENT_BY_ID.get(id)!; return `${i.id}: ${i.name} (${i.category}, ${i.state}, ${i.minG}–${i.maxG} g${price(id)})`; };
  const others = foods.filter((i) => !have.includes(i.id) && !buying.includes(i.id) && !ALWAYS_HOME.includes(i.id));
  // The level and budget on their page are newer than what the form said.
  const personal = intake.personal ? { ...intake.personal, brief: intake.personal.brief.filter((l) => !/^(In the kitchen they are|Cooking level they chose|Food budget): /.test(l)), dishes: [] } : { brief: [], dishes: [], usualTraining: null };
  const prompt = [
    `This client has told us which foods they always have at home. Write ${KITCHEN_RECIPES + 2} ${meal.slot} recipes they can cook from that kitchen tonight, each about ${meal.kcal} kcal and ${meal.protein} g protein.`,
    '',
    'How this differs from writing a full plan:',
    `- How much they like to cook: ${COOKING[cooking].write} Every recipe: at most ${COOKING[cooking].foods} main foods (seasoning, sauces and cooking fat don't count), ${COOKING[cooking].steps} steps and ${COOKING[cooking].minutes} minutes in total. This replaces anything else said about how many steps to write.`,
    '- Cook from what they have. Every main protein and main carbohydrate must come from the "At home" or "On their shopping list" foods.',
    '- Healthy above all: real food, good protein, and at least 80 g of vegetables or fruit in every lunch and dinner. Breakfast gets fruit or vegetables where they suit it.',
    `- A recipe may add at most ${MAX_TO_BUY} foods from the "Could buy" list, and only when they truly lift the dish. Most recipes should add none.`,
    '- The limits on pasta, bread, oats and other grains are for a whole plan. Here, use any food they have at home.',
    '- If they have none of the cooking fats, bake, grill, poach, steam or boil instead.',
    '- Lean on the foods they love. Give each recipe a different main protein where they have more than one, and otherwise a different way of cooking it.',
    ...(budget ? [budget.level === 'low'
      ? '- They want to keep the food bill low. Build at least two recipes on the cheaper foods they have, such as eggs, beans, tinned fish or chicken thighs, and add nothing to buy unless the dish needs it. The food should still feel generous.'
      : '- They have an average food budget. Keep expensive foods to one recipe at most.'] : []),
    ...(prices ? [`- Prices are from ${prices.shop}.${prices.most ? ` Keep each plate under about €${(prices.most / 100).toFixed(2)}.` : ''} Never write a price or a shop in a recipe.`] : []),
    '- They live in Malta: simple Maltese and Mediterranean home cooking suits well, unless it is a style they avoid.',
    '',
    'At home:', ...have.map(line), ...ALWAYS_HOME.map(line),
    ...(buying.length ? ['', 'On their shopping list this week, so they will have it too:', ...buying.map(line)] : []),
    '',
    `Loved most: ${love.length ? love.join(', ') : 'nothing marked'}`,
    `Dishes they already have, so write something different: ${avoid.join('; ') || 'none'}`,
    ...(turnedDown.length ? [`They just asked for something else instead of these, so go in a clearly different direction, with other flavours and other ways of cooking: ${turnedDown.join('; ')}`] : []),
    `Avoid these dish styles: ${intake.rules.avoidDishStyles.join(', ') || 'none'}`,
    `Words that must not appear in any dish name or method: ${intake.rules.excludedTerms.join(', ') || 'none'}`,
    '',
    ...personalBrief({ ...intake, personal }),
    'Could buy:', ...others.filter((i) => !budget?.costly.includes(i.id)).map((i) => line(i.id)),
  ].join('\n');
  // Costly foods stay in the schema: using one drops that recipe in kitchenProblems, not the whole answer.
  const ids = [...have, ...buying, ...ALWAYS_HOME, ...others.map((i) => i.id)] as [string, ...string[]];
  return { system: systemFor({ personal }), prompt, schema: recipeSchema(ids, [meal.slot], personal) };
}

/** Four options when they pass every check, never one that doesn't. Tries once more, saying what was wrong, when some are missing. */
export async function kitchenRecipes(ask: KitchenAsk, write: typeof askClaude = askClaude): Promise<{ recipes: Recipe[]; usage: ClaudeUsage[] }> {
  const { system, prompt, schema } = kitchenPrompt(ask);
  const good: Recipe[] = [];
  // Right in every way but over their budget: only used when there aren't enough others, cheapest first.
  const dear: Recipe[] = [];
  let problems: string[] = [];
  const usage: ClaudeUsage[] = [];
  for (let attempt = 0; attempt < 2 && good.length < KITCHEN_RECIPES; attempt++) {
    const again = attempt ? `\n\nThese are already accepted, so write ${KITCHEN_RECIPES - good.length + 2} different ones: ${good.map((r) => r.name).join('; ') || 'none'}${problems.length ? `\nThe first try also had these problems. Write new recipes without them:\n${problems.map((p) => `- ${p}`).join('\n')}` : ''}` : '';
    let answer;
    try {
      answer = await write({ system, prompt: prompt + again, schema, effort: 'medium', maxTokens: 16000 });
    } catch (err) {
      // Options that passed are worth having, also when the second try fails.
      if (good.length || dear.length) break;
      throw err;
    }
    usage.push(answer.usage);
    problems = [];
    for (const p of answer.data.recipes) {
      const r = toRecipe(p, ask.meal);
      const wrong = kitchenProblems(r, ask);
      const over = tooDear(r, ask.prices);
      const twice = [...ask.avoid, ...[...good, ...dear].map((x) => x.name)].some((n) => n.toLowerCase() === r.name.toLowerCase());
      if (wrong.length) problems.push(...wrong);
      else if (twice) continue;
      else if (over) { dear.push(r); problems.push(over); }
      else good.push(r);
    }
  }
  const costOf = (r: Recipe) => plateCents(r, ask.prices!.perGram)!;
  return { recipes: [...mostDifferent(good), ...dear.sort((a, b) => costOf(a) - costOf(b))].slice(0, KITCHEN_RECIPES), usage };
}

/** Four that differ the most: a new main protein and carbohydrate before the same pair again. */
function mostDifferent(all: Recipe[]): Recipe[] {
  const pair = (r: Recipe) => `${r.mainProteinId}|${r.mainCarbId ?? ''}`;
  const first = all.filter((r, i) => all.findIndex((x) => pair(x) === pair(r)) === i);
  return [...first, ...all.filter((r) => !first.includes(r))].slice(0, KITCHEN_RECIPES);
}
