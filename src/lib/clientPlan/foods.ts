// The foods a client can tick in "My kitchen", by their everyday names: three
// kinds of Greek yoghurt in the library are one food here. Pure.
import { ALWAYS_HOME, isProtein } from '@/lib/mealPlan/kitchenFoods';
import type { Ingredient } from '@/lib/mealPlan/ingredientTypes';
import { GROUPS, type Food } from './plan';

const ORDER = Object.keys(GROUPS);

/** Shown straight away; the rest sit behind "More". */
const COMMON = new Set([
  'chicken_breast', 'chicken_thigh', 'beef_mince_5', 'turkey_mince', 'eggs', 'salmon', 'tuna_canned', 'prawns', 'lampuki',
  'greek_yoghurt_0', 'feta', 'mozzarella', 'parmesan', 'cheddar', 'milk_semi',
  'potatoes', 'sweet_potato', 'white_rice', 'pasta', 'oats', 'couscous', 'sourdough', 'chickpeas',
  'red_pepper', 'courgette', 'tomatoes', 'cucumber', 'carrots', 'broccoli', 'onion', 'spinach', 'mushrooms',
  'banana', 'apple', 'orange', 'strawberries', 'blueberries',
  'olive_oil', 'butter', 'avocado', 'almonds', 'peanut_butter',
  'garlic', 'lemon_juice', 'honey', 'soy_sauce', 'passata', 'paprika', 'oregano',
]);

/** A food the way a person says it, not the way a kitchen scale needs it: "white rice (dry)" → "rice", "plain 0% Greek yoghurt" → "Greek yoghurt", "cod fillet" → "cod". */
export const plain = (name: string) => name
  .replace(/\s*\([^)]*\)/g, '').split(',')[0]
  .replace(/\b(plain|boneless|skinless|peeled|tinned|frozen|fresh|ground|lean|soft|pure|extra virgin|(full|low|part)-(fat|skim)|semi-skimmed|rolled|white(?= rice)|in (water|olive oil))\b/gi, '')
  .replace(/\d+([–-]\d+)?%( fat)?/g, '').replace(/ fillets?$/, '')
  .replace(/\s+/g, ' ').trim();

export const foodKey = (i: Pick<Ingredient, 'name'>) => plain(i.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The foods to tick, grouped, from the ingredients this client may have. */
export function foodsFrom(ingredients: Ingredient[]): Food[] {
  const foods = new Map<string, Food>();
  for (const i of ingredients) {
    if (ALWAYS_HOME.includes(i.id)) continue;
    const key = foodKey(i);
    const food = foods.get(key) ?? { key, name: plain(i.name).replace(/^./, (c) => c.toUpperCase()), group: i.category, common: false, protein: false };
    foods.set(key, { ...food, common: food.common || COMMON.has(i.id), protein: food.protein || isProtein(i.id) });
  }
  return [...foods.values()].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
}
