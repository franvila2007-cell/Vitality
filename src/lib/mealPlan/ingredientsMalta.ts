// Foods people in Malta cook with that the shared library (ingredients.data.ts)
// doesn't have. Kept apart on purpose: that list goes into every gym plan's
// brief, which must never change. These are only offered in "My kitchen" on
// Vitality plan pages. Values are USDA SR Legacy per 100 g, as shown in
// FoodData Central's search (three significant figures).
import type { Ingredient, IngredientCategory, IngredientTag } from './ingredientTypes';

const food = (id: string, fdcId: number, name: string, category: IngredientCategory, tags: IngredientTag[], minG: number, maxG: number, aliases: string[], usdaDescription: string, [protein, carbs, fat, fibre, usdaKcal]: number[]): Ingredient =>
  ({ id, name, category, state: id === 'capers' ? 'ready' : 'raw', tags, minG, maxG, aliases, fdcId, usdaDescription, per100g: { protein, carbs, fat, fibre, usdaKcal } });

export const MALTA_INGREDIENTS: Ingredient[] = [
  food('lampuki', 171959, 'lampuki fillet', 'protein', ['fish', 'seafood'], 120, 400, ['lampuki', 'lampuka', 'mahi mahi', 'white fish', 'fish'], 'Fish, mahimahi, raw', [18.5, 0, 0.7, 0, 85]),
  food('swordfish', 173703, 'swordfish', 'protein', ['fish', 'seafood'], 120, 350, ['swordfish', 'pixxispad', 'fish'], 'Fish, swordfish, raw', [19.7, 0, 6.65, 0, 144]),
  food('rabbit', 172521, 'rabbit (meat only)', 'protein', ['meat'], 120, 350, ['rabbit', 'fenek'], 'Game meat, rabbit, domesticated, composite of cuts, raw', [20, 0, 5.55, 0, 136]),
  food('pumpkin', 168448, 'pumpkin', 'veg', [], 50, 400, ['pumpkin', 'qara'], 'Pumpkin, raw', [1, 6.5, 0.1, 0.5, 26]),
  food('kohlrabi', 168424, 'kohlrabi', 'veg', [], 50, 300, ['kohlrabi', 'gidra'], 'Kohlrabi, raw', [1.7, 6.2, 0.1, 3.6, 27]),
  food('artichokes', 169205, 'artichokes', 'veg', [], 50, 300, ['artichoke', 'artichokes', 'qaqocc'], 'Artichokes, (globe or french), raw', [3.27, 10.5, 0.15, 5.4, 47]),
  food('capers', 172238, 'capers', 'flavour', [], 3, 20, ['capers', 'kappar'], 'Capers, canned', [2.36, 4.89, 0.86, 3.2, 23]),
  food('mandarins', 169105, 'mandarins (peeled)', 'fruit', [], 60, 300, ['mandarin', 'mandarins', 'clementine', 'tangerine'], 'Tangerines, (mandarin oranges), raw', [0.81, 13.3, 0.31, 1.8, 53]),
];
