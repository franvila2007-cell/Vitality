// What to order when eating out. Every order is built from the same ingredient
// library as the recipes, with everyday restaurant portions, so it goes through
// the same food rules: a client is only ever shown dishes they may have. What a
// kitchen really serves differs, so the numbers are always called a rough guess.
import { kitchenIngredients, type FoodRules } from '@/lib/mealPlan/intake';
import type { IngredientTag } from '@/lib/mealPlan/ingredientTypes';
import { recipeNutrition } from '@/lib/mealPlan/nutrition';
import type { OutPlace } from './plan';

type Order = { key: string; name: string; ask: string; /** "ingredient:grams", weighed as in the library */ of: string };
type Place = {
  key: string; name: string; breakfast?: boolean;
  /** Often in the kitchen even when it's not in the name: anyone who avoids one of these isn't shown the place */
  risk: IngredientTag[];
  /** Words for this kind of food, matched against styles they told us they don't like */
  styles: string[];
  orders: Order[];
};

const PLACES: Place[] = [
  { key: 'grill', name: 'Grill', risk: [], styles: ['grill', 'steak', 'barbecue', 'bbq'], orders: [
    { key: 'grill-chicken', name: 'Grilled chicken with potatoes and vegetables', ask: 'Ask for the sauce on the side.', of: 'chicken_breast:200 potatoes:250 broccoli:80 carrots:60 olive_oil:12' },
    { key: 'grill-steak', name: 'Sirloin steak with a baked potato and salad', ask: 'Ask for the butter and sauce on the side.', of: 'sirloin_steak:200 potatoes:280 butter:10 romaine:60 tomatoes:60 olive_oil:8' },
    { key: 'grill-lamb', name: 'Grilled lamb with salad and roast potatoes', ask: 'Ask for extra salad instead of bread.', of: 'lamb_leg:180 potatoes:220 romaine:60 tomatoes:80 olive_oil:12' },
    { key: 'grill-potato', name: 'Baked potato with beans, cheese and salad', ask: 'Ask for the dressing on the side.', of: 'potatoes:350 kidney_beans:130 cheddar:40 romaine:60 tomatoes:60 olive_oil:6' },
  ] },
  { key: 'fish', name: 'Fish restaurant', risk: ['fish', 'shellfish', 'mollusc', 'seafood'], styles: ['seafood', 'fish'], orders: [
    { key: 'fish-bass', name: 'Grilled sea bass with potatoes and salad', ask: 'Ask for it grilled, with lemon.', of: 'sea_bass:220 potatoes:220 romaine:60 tomatoes:80 olive_oil:14' },
    { key: 'fish-prawns', name: 'Garlic prawns with rice and salad', ask: 'Ask for the garlic butter on the side.', of: 'prawns:220 white_rice:75 butter:15 garlic:6 romaine:60 tomatoes:60 olive_oil:5' },
    { key: 'fish-swordfish', name: 'Grilled swordfish with vegetables and potatoes', ask: 'Ask for double vegetables.', of: 'swordfish:200 potatoes:200 courgette:100 aubergine:80 olive_oil:14' },
    { key: 'fish-octopus', name: 'Octopus salad with bread', ask: 'Ask for the oil on the side.', of: 'octopus:200 sourdough:70 tomatoes:100 olives:25 olive_oil:14' },
  ] },
  { key: 'italian', name: 'Italian', risk: [], styles: ['italian', 'pasta', 'pizza'], orders: [
    { key: 'it-tagliata', name: 'Steak tagliata with rocket, parmesan and bread', ask: 'Ask for the dressing on the side.', of: 'sirloin_steak:200 rocket:50 parmesan:15 tomatoes:60 sourdough:70 olive_oil:12' },
    { key: 'it-chicken-pasta', name: 'Chicken pasta in tomato sauce', ask: 'Tomato sauce instead of cream.', of: 'pasta:90 chicken_breast:140 passata:130 olive_oil:12 parmesan:10' },
    { key: 'it-pasta', name: 'Pasta with tomato, basil and mozzarella', ask: 'Add a side salad.', of: 'pasta:100 passata:140 mozzarella:60 olive_oil:10 basil:5 romaine:60' },
    { key: 'it-pizza', name: 'Margherita pizza with a side salad', ask: 'Add chicken or tuna on top for more protein.', of: 'sourdough:200 mozzarella:100 passata:90 olive_oil:8 romaine:60' },
  ] },
  { key: 'asian', name: 'Asian', risk: ['soy', 'sesame', 'gluten', 'peanut', 'shellfish'], styles: ['asian', 'chinese', 'thai', 'japanese'], orders: [
    { key: 'as-chicken', name: 'Chicken stir-fry with vegetables and rice', ask: 'Ask for steamed rice.', of: 'chicken_breast:170 white_rice:80 broccoli:80 red_pepper:70 soy_sauce:15 olive_oil:15 honey:8' },
    { key: 'as-salmon', name: 'Salmon with rice and greens', ask: 'Ask for the sauce on the side.', of: 'salmon:160 white_rice:80 broccoli:100 soy_sauce:15 olive_oil:6' },
    { key: 'as-noodles', name: 'Prawn rice noodles with vegetables', ask: 'Ask for extra vegetables.', of: 'prawns:170 rice_noodles:85 red_pepper:70 carrots:50 soy_sauce:15 olive_oil:15' },
    { key: 'as-egg', name: 'Egg fried rice with extra vegetables', ask: 'Ask for an extra egg.', of: 'eggs:150 white_rice:85 peas:60 carrots:50 soy_sauce:12 olive_oil:14' },
  ] },
  { key: 'indian', name: 'Indian', risk: ['dairy', 'tree_nut', 'mustard'], styles: ['indian', 'curry', 'spicy'], orders: [
    { key: 'in-tikka', name: 'Chicken tikka with rice and salad', ask: 'Dry tikka, with yoghurt on the side.', of: 'chicken_breast:200 white_rice:75 greek_yoghurt_full:60 cucumber:60 tomatoes:60 ghee:10' },
    { key: 'in-prawn', name: 'Prawn curry in tomato sauce with rice', ask: 'Tomato sauce instead of cream.', of: 'prawns:200 white_rice:75 chopped_tomatoes:150 onion:60 ghee:15' },
    { key: 'in-dal', name: 'Lentil dal with rice and yoghurt', ask: 'Ask for yoghurt on the side.', of: 'red_lentils:80 white_rice:60 onion:60 chopped_tomatoes:80 ghee:14 greek_yoghurt_full:80' },
    { key: 'in-chana', name: 'Chickpea curry with rice', ask: 'Ask for a side salad.', of: 'chickpeas:200 white_rice:65 chopped_tomatoes:150 onion:60 ghee:14' },
  ] },
  { key: 'kebab', name: 'Kebab', risk: ['sesame', 'gluten'], styles: ['turkish', 'kebab', 'middle eastern', 'lebanese'], orders: [
    { key: 'ke-chicken', name: 'Chicken shish with rice and salad', ask: 'Garlic sauce on the side.', of: 'chicken_thigh:200 white_rice:75 romaine:60 tomatoes:60 cucumber:50 olive_oil:12' },
    { key: 'ke-lamb', name: 'Lamb shish in pitta with salad', ask: 'Ask for double salad.', of: 'lamb_leg:180 pitta:90 romaine:50 tomatoes:60 onion:30 olive_oil:10' },
    { key: 'ke-hummus', name: 'Hummus and chickpea plate with pitta', ask: 'Ask for extra salad.', of: 'hummus:90 chickpeas:100 pitta:90 cucumber:60 tomatoes:80 olive_oil:6' },
  ] },
  { key: 'burger', name: 'Burgers', risk: ['gluten'], styles: ['burger', 'fast food', 'american'], orders: [
    { key: 'bu-salad', name: 'Cheeseburger with a side salad', ask: 'Swap the chips for salad.', of: 'beef_mince_10:150 sourdough:80 cheddar:25 romaine:70 tomatoes:60 olive_oil:8' },
    { key: 'bu-chicken', name: 'Grilled chicken burger with a side salad', ask: 'Grilled, with the sauce on the side.', of: 'chicken_breast:160 sourdough:80 romaine:70 tomatoes:60 olive_oil:12' },
    { key: 'bu-chips', name: 'Beef burger with chips', ask: 'Sauces on the side.', of: 'beef_mince_10:150 sourdough:80 potatoes:200 olive_oil:18 romaine:20 tomatoes:30' },
    { key: 'bu-bean', name: 'Bean burger with a side salad', ask: 'Swap the chips for salad.', of: 'black_beans:180 sourdough:80 avocado:40 romaine:70 tomatoes:60 olive_oil:10' },
  ] },
  { key: 'maltese', name: 'Maltese', risk: [], styles: ['maltese', 'malta'], orders: [
    { key: 'ma-ftira', name: 'Ftira with tuna, tomatoes and olives', ask: 'Ask for extra tuna and less oil.', of: 'sourdough:130 tuna_canned:110 tomatoes:80 olives:20 capers:8 olive_oil:12' },
    { key: 'ma-rabbit', name: 'Rabbit stew with potatoes and peas', ask: 'Potatoes or bread, whichever you like more.', of: 'rabbit:200 potatoes:230 peas:60 chopped_tomatoes:120 onion:50 olive_oil:14' },
    { key: 'ma-lampuki', name: 'Grilled lampuki with tomatoes, capers and potatoes', ask: 'Grilled instead of fried.', of: 'lampuki:220 potatoes:220 tomatoes:100 capers:8 olive_oil:15' },
    { key: 'ma-ravioli', name: 'Ricotta ravioli in tomato sauce', ask: 'Add a side salad.', of: 'pasta:90 ricotta:130 passata:140 parmesan:12 olive_oil:8' },
  ] },
  { key: 'cafe', name: 'Café', breakfast: true, risk: [], styles: ['cafe', 'brunch'], orders: [
    { key: 'ca-eggs', name: 'Eggs and avocado on toast', ask: 'Ask for an extra egg.', of: 'eggs:120 sourdough:70 avocado:60 butter:6' },
    { key: 'ca-salmon', name: 'Smoked salmon and eggs on toast', ask: 'Ask for the butter on the side.', of: 'smoked_salmon:60 eggs:110 sourdough:70 butter:6' },
    { key: 'ca-yoghurt', name: 'Greek yoghurt with fruit, oats and honey', ask: 'Ask for extra yoghurt.', of: 'greek_yoghurt_2:250 oats:35 blueberries:60 strawberries:60 honey:12' },
    { key: 'ca-omelette', name: 'Cheese omelette with salad and bread', ask: 'Ask for salad instead of chips.', of: 'eggs:165 cheddar:25 butter:8 sourdough:45 romaine:50 tomatoes:50' },
    { key: 'ca-chicken', name: 'Chicken salad with bread', ask: 'Ask for the dressing on the side.', of: 'chicken_breast:150 romaine:90 tomatoes:80 cucumber:60 sourdough:60 olive_oil:14' },
  ] },
];
const NOT_BREAKFAST = new Set(['ca-chicken']);

/** The places and orders this client may have. */
export function eatingOut(rules: FoodRules): OutPlace[] {
  const may = new Set(kitchenIngredients(rules).map((i) => i.id));
  const no = [...rules.excludedTerms, ...rules.avoidDishStyles].map((t) => t.toLowerCase().trim()).filter(Boolean);
  const avoided = (words: string[]) => no.some((t) => words.some((w) => t.includes(w)));
  return PLACES.filter((p) => !p.risk.some((t) => rules.excludedTags.includes(t)) && !avoided(p.styles)).map((p) => ({
    key: p.key, name: p.name,
    orders: p.orders.flatMap((o) => {
      const items = o.of.split(' ').map((x) => { const [ingredientId, g] = x.split(':'); return { ingredientId, grams: Number(g), role: 'fixed' as const }; });
      if (!items.every((i) => may.has(i.ingredientId)) || no.some((t) => o.name.toLowerCase().includes(t))) return [];
      const { kcal, protein, carbs, fat } = recipeNutrition(items).display;
      return [{ key: o.key, name: o.name, ask: no.some((t) => o.ask.toLowerCase().includes(t)) ? '' : o.ask, kcal: Math.round(kcal / 10) * 10, protein, carbs, fat, breakfast: !!p.breakfast && !NOT_BREAKFAST.has(o.key) }];
    }),
  })).filter((p) => p.orders.length);
}
