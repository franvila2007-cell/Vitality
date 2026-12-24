// Small facts about foods in "My kitchen". Pure: safe in the browser.
import { INGREDIENT_BY_ID } from './nutrition';

/** Nobody should have to tick these. */
export const ALWAYS_HOME = ['salt', 'black_pepper'];

/** Enough protein to build a meal on. */
export const isProtein = (id: string) => {
  const i = INGREDIENT_BY_ID.get(id);
  return !!i && (i.category === 'protein' || (i.category === 'dairy' && i.per100g.protein >= 8) || i.tags.includes('legume'));
};
