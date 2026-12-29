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

const toItem = (p: ParsedFoodPart): HadItem => {
  // Not on the food list: its calories are a guess, and we never guess the rest.
  const known = !!p.matchedFood;
  return { label: p.label.replace(/^./, (c) => c.toUpperCase()).slice(0, LABEL_MAX), kcal: Math.round(p.cal), protein: known ? Math.round(p.prot) : null, carbs: known ? Math.round(p.carb) : null, fat: known ? Math.round(p.fat) : null };
};

export async function readMeal(admin: Admin, text: string, opts: { /** books one AI read; false when there are none left today */ mayAsk: () => Promise<boolean>; ask?: typeof llmParseFoodMessage }): Promise<ReadMeal> {
  const { mayAsk, ask = llmParseFoodMessage } = opts;
  const foods = await foodList(admin);
  const read = parseFoodText(text, foods);
  const sure = read.confident.map(toItem);
  if (!read.needsLLM) return { items: sure, missing: [] };
  const key = process.env.ANTHROPIC_API_KEY;
  const answer = key && (await mayAsk()) ? await ask(read.llmTexts.join(', '), Object.keys(foods.db), key) : null;
  const more = (answer ?? []).flatMap((x) => { const p = llmItemToPart(x, foods); return p ? [toItem(p)] : []; });
  return { items: [...sure, ...more], missing: more.length ? [] : read.llmTexts };
}
