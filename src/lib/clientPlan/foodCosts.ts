// How much a food usually costs next to others like it: low, medium or high.
// Never a price. The coach can change any of these on /coach/food-costs; these
// are the starting points. A food that isn't listed is low.
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';

export type Band = 'low' | 'medium' | 'high';
export const BANDS: Band[] = ['low', 'medium', 'high'];
export const isBand = (v: unknown): v is Band => BANDS.includes(v as Band);

const HIGH = ['sirloin_steak', 'ribeye_steak', 'flank_steak', 'lamb_leg', 'salmon', 'smoked_salmon', 'cod', 'haddock', 'sea_bass', 'tuna_steak', 'swordfish', 'prawns', 'squid', 'octopus', 'goats_cheese', 'asparagus', 'artichokes', 'raspberries', 'blueberries', 'cherries', 'mango', 'pomegranate', 'medjool_dates', 'avocado_oil', 'almond_butter', 'walnuts', 'almonds', 'cashews', 'maple_syrup'];
const MEDIUM = ['chicken_breast', 'turkey_mince', 'beef_mince_5', 'beef_mince_10', 'pork_tenderloin', 'rabbit', 'lampuki', 'trout', 'tilapia', 'mackerel', 'egg_whites', 'cottage_cheese', 'ricotta', 'feta', 'mozzarella', 'parmesan', 'cheddar', 'kefir', 'quinoa', 'sourdough', 'rocket', 'mushrooms', 'red_pepper', 'butternut_squash', 'strawberries', 'grapes', 'kiwi', 'pineapple', 'figs', 'apricots', 'avocado', 'olives', 'ghee', 'coconut_oil', 'beef_tallow', 'pumpkin_seeds', 'chia_seeds', 'pesto', 'dark_chocolate', 'honey', 'capers'];
const START = new Map<string, Band>([...MEDIUM.map((id): [string, Band] => [id, 'medium']), ...HIGH.map((id): [string, Band] => [id, 'high'])]);

export type Bands = Record<string, Band>;
/** Every food's band, with the coach's changes on top. */
export const allBands = (changed: { ingredient_id: string; band: string }[] = []): Bands => ({
  ...Object.fromEntries([...INGREDIENT_BY_ID.keys()].map((id) => [id, START.get(id) ?? 'low'])),
  ...Object.fromEntries(changed.filter((c) => INGREDIENT_BY_ID.has(c.ingredient_id) && isBand(c.band)).map((c) => [c.ingredient_id, c.band])),
}) as Bands;
