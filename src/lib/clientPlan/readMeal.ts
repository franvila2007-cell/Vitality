// "Chicken wrap and chips" → foods with their calories. The app's own food list
// reads it first, for free; only what it doesn't know goes to the AI, which can
// match a food on the list or, failing that, make a rough guess at calories and
// nothing more. Nothing but the typed words is sent. Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';
import { buildVittoFoods } from '@/lib/vitto/buildFoods';
import { llmItemToPart, parseFoodText, type ParsedFoodPart, type VittoFoods } from '@/lib/vitto/foodParser';
import { llmParseFoodMessage } from '@/lib/vitto/llmFallback';
import { LABEL_MAX, type HadItem } from './log';

type Admin = ReturnType<typeof createAdminClient>;
export type ReadMeal = { items: HadItem[]; /** what we couldn't work out, in their words */ missing: string[] };

let kept: { at: number; foods: VittoFoods } | null = null;
async function foodList(admin: Admin): Promise<VittoFoods> {
  if (kept && Date.now() - kept.at < 10 * 60_000) return kept.foods;
  const [foods, synonyms] = await Promise.all([admin.from('foods_global').select('name, type, data'), admin.from('food_synonyms').select('phrase, canonical')]);
  if (foods.error) throw foods.error;
  if (synonyms.error) throw synonyms.error;
  kept = { at: Date.now(), foods: buildVittoFoods(foods.data, synonyms.data, []) };
  return kept.foods;
}

// The app's list has one pizza: a big takeaway one to share (2,280 kcal). Someone
// logging "a pizza" had a restaurant one, so here that's a classic margherita
// (Pizza Express, 327 g, from CalorieKing). The list's own pizza stays for sizes
// it fits: medium, large and takeaway, and as the base for mini and personal ones.
const PIZZA = String.raw`(?:(?!and\b|with\b|then\b|plus\b)[a-z]+[ -]+){0,3}(?:pizzas?|piza|pitza|margherita)\b`;
const LIST_PIZZA = new RegExp(String.raw`\b(?:tiny|mini|personal|snack|medium|med|large|big|xl|xxl|huge|giant|family)\b[ -]+(?:sized? )?${PIZZA}`, 'i');
const PLAIN_SIZE = new RegExp(String.raw`\b(?:small|regular|normal|standard|average)[ -]+(?:sized? )?(?=${PIZZA})`, 'gi');
const TAKEAWAY = new RegExp(String.raw`\btake[- ]?away[ -]+(?=${PIZZA})`, 'gi');
const RESTAURANT_PIZZA: VittoFoods['db'][string] = { type: 'dish', cal: 834, prot: 37.6, carb: 111.5, fat: 24.9, avgGrams: 327 };
const withPizza = (foods: VittoFoods, text: string): VittoFoods => (LIST_PIZZA.test(text) ? foods : { ...foods, db: { ...foods.db, pizza: RESTAURANT_PIZZA } });

const toItem = (p: ParsedFoodPart): HadItem => {
  // Not on the food list: its calories are a guess, and we never guess the rest.
  const known = !!p.matchedFood;
  return { label: p.label.replace(/^./, (c) => c.toUpperCase()).slice(0, LABEL_MAX), kcal: Math.round(p.cal), protein: known ? Math.round(p.prot) : null, carbs: known ? Math.round(p.carb) : null, fat: known ? Math.round(p.fat) : null };
};

export async function readMeal(admin: Admin, text: string, opts: { /** books one AI read; false when there are none left today */ mayAsk: () => Promise<boolean>; ask?: typeof llmParseFoodMessage }): Promise<ReadMeal> {
  const { mayAsk, ask = llmParseFoodMessage } = opts;
  // A takeaway pizza is a large one, unless they said another size.
  const said = text.replace(TAKEAWAY, LIST_PIZZA.test(text) || text.search(PLAIN_SIZE) >= 0 ? '' : 'large ').replace(PLAIN_SIZE, '');
  const foods = withPizza(await foodList(admin), said);
  const read = parseFoodText(said, foods);
  const sure = read.confident.map(toItem);
  if (!read.needsLLM) return { items: sure, missing: [] };
  const key = process.env.ANTHROPIC_API_KEY;
  const answer = key && (await mayAsk()) ? await ask(read.llmTexts.join(', '), Object.keys(foods.db), key) : null;
  const more = (answer ?? []).flatMap((x) => { const p = llmItemToPart(x, foods); return p ? [toItem(p)] : []; });
  return { items: [...sure, ...more], missing: more.length ? [] : read.llmTexts };
}
