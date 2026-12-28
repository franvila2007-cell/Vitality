// How each food is bought: by the piece, by the pack, or loose by weight. The
// sizes are ordinary ones, only used to count (what you'd eat of a medium
// apple, a normal tin); the exact amount needed is always shown next to it.
// Foods not listed are bought by weight.
type Unit = { g: number; one: string; many: string; pack: boolean };
const piece = (g: number, one: string, many = `${one}s`): Unit => ({ g, one, many, pack: false });
const pack = (g: number, one: string, many = `${one}s`): Unit => ({ g, one, many, pack: true });

const UNITS: Record<string, Unit> = {
  eggs: piece(50, 'egg'), egg_whites: pack(500, 'carton'), smoked_salmon: pack(100, 'pack'),
  tuna_canned: pack(110, 'tin'), sardines_canned: pack(90, 'tin'),

  greek_yoghurt_0: pack(500, 'tub'), greek_yoghurt_2: pack(500, 'tub'), greek_yoghurt_full: pack(500, 'tub'),
  cottage_cheese: pack(300, 'tub'), ricotta: pack(250, 'tub'), feta: pack(200, 'pack'), mozzarella: pack(125, 'ball'),
  parmesan: pack(150, 'small piece'), cheddar: pack(200, 'pack'), goats_cheese: pack(150, 'pack'),
  milk_whole: pack(1000, 'litre'), milk_semi: pack(1000, 'litre'), kefir: pack(500, 'bottle'),

  potatoes: piece(170, 'potato', 'potatoes'), sweet_potato: piece(200, 'sweet potato', 'sweet potatoes'),
  white_rice: pack(1000, 'bag'), brown_rice: pack(1000, 'bag'), pasta: pack(500, 'pack'), wholewheat_pasta: pack(500, 'pack'),
  rice_noodles: pack(250, 'pack'), oats: pack(500, 'bag'), quinoa: pack(500, 'bag'), couscous: pack(500, 'bag'), bulgur: pack(500, 'bag'),
  red_lentils: pack(500, 'bag'), sourdough: pack(500, 'loaf', 'loaves'), wholemeal_bread: pack(500, 'loaf', 'loaves'),
  pitta: pack(360, 'pack'), corn_tortilla: pack(240, 'pack'), rye_crispbread: pack(200, 'pack'), rice_cakes: pack(100, 'pack'),
  chickpeas: pack(240, 'tin'), kidney_beans: pack(240, 'tin'), black_beans: pack(240, 'tin'),

  red_pepper: piece(120, 'pepper'), green_pepper: piece(120, 'pepper'), courgette: piece(200, 'courgette'), tomatoes: piece(120, 'tomato', 'tomatoes'),
  cucumber: piece(300, 'cucumber'), carrots: piece(60, 'carrot'), onion: piece(110, 'onion'), aubergine: piece(400, 'aubergine'),
  beetroot: piece(80, 'beetroot', 'beetroots'), kohlrabi: piece(200, 'kohlrabi', 'kohlrabi'), artichokes: piece(120, 'artichoke'),
  broccoli: piece(300, 'head'), cauliflower: piece(550, 'head'), cabbage: piece(800, 'cabbage'), romaine: piece(300, 'lettuce'),
  celery: piece(400, 'bunch', 'bunches'), butternut_squash: piece(800, 'squash', 'squashes'),
  spinach: pack(200, 'bag'), rocket: pack(80, 'bag'), kale: pack(200, 'bag'), asparagus: pack(200, 'bunch', 'bunches'), mushrooms: pack(250, 'pack'), peas: pack(500, 'bag'),

  apple: piece(180, 'apple'), banana: piece(115, 'banana'), orange: piece(140, 'orange'), kiwi: piece(70, 'kiwi'), mango: piece(200, 'mango', 'mangoes'),
  pear: piece(175, 'pear'), peach: piece(150, 'peach', 'peaches'), nectarine: piece(140, 'nectarine'), plums: piece(65, 'plum'), apricots: piece(35, 'apricot'),
  figs: piece(50, 'fig'), mandarins: piece(80, 'mandarin'), medjool_dates: piece(22, 'date'), melon: piece(550, 'melon'), pineapple: piece(500, 'pineapple'),
  pomegranate: piece(150, 'pomegranate'), blueberries: pack(125, 'punnet'), raspberries: pack(125, 'punnet'), strawberries: pack(250, 'punnet'),

  avocado: piece(140, 'avocado'), butter: pack(250, 'pack'), ghee: pack(250, 'jar'), beef_tallow: pack(250, 'jar'),
  olive_oil: pack(500, 'bottle'), avocado_oil: pack(250, 'bottle'), coconut_oil: pack(300, 'jar'), olives: pack(150, 'jar'),
  walnuts: pack(150, 'bag'), almonds: pack(150, 'bag'), cashews: pack(150, 'bag'), pumpkin_seeds: pack(150, 'bag'), chia_seeds: pack(150, 'bag'),
  flaxseed: pack(200, 'bag'), sesame_seeds: pack(100, 'bag'), peanut_butter: pack(300, 'jar'), almond_butter: pack(200, 'jar'),
  coconut_milk: pack(400, 'tin'), dark_chocolate: pack(100, 'bar'),

  garlic: piece(40, 'bulb'), ginger: piece(80, 'small piece'), lemon_juice: piece(40, 'lemon'), lime_juice: piece(30, 'lime'),
  honey: pack(340, 'jar'), maple_syrup: pack(250, 'bottle'), balsamic: pack(250, 'bottle'), mustard: pack(200, 'jar'), soy_sauce: pack(150, 'bottle'),
  passata: pack(500, 'bottle'), chopped_tomatoes: pack(400, 'tin'), salsa: pack(200, 'jar'), hummus: pack(200, 'tub'), pesto: pack(190, 'jar'), capers: pack(100, 'jar'),
  basil: pack(25, 'small bunch', 'small bunches'), parsley: pack(25, 'small bunch', 'small bunches'), salt: pack(500, 'pack'),
  ...Object.fromEntries(['paprika', 'cumin', 'chilli_powder', 'turmeric', 'cinnamon', 'oregano', 'garlic_powder', 'black_pepper'].map((id) => [id, pack(40, 'small jar')])),
};

export type Buy = { id: string; /** null: only pinches of it */ grams: number | null };

const weight = (g: number) => (g >= 1000 ? `${Number((g / 1000).toFixed(2))} kg` : `${Math.round(g)} g`);
/** Up to the next 50 g, unless it's only a few grams over. */
const round50 = (g: number) => Math.max(50, Math.ceil((g - 10) / 50) * 50);
/** Whole packs. Nobody opens a second tin for the last spoonful. */
export const packs = (g: number, size: number) => Math.max(1, Math.ceil(g / size - 0.05));
/** Whole ones, but nobody buys a third apple for one more bite. */
const count = (g: number, u: Unit, size = u.g) => (u.pack ? packs(g, size) : Math.max(1, Math.ceil(g / size - 0.15)));

/** Grams they walk out with, for what's sold by weight. */
export const boughtGrams = (id: string, grams: number) => { const u = UNITS[id]; return u && !u.pack ? count(grams, u) * u.g : round50(grams); };

/** An amount the way you'd shop for it: "2 apples", "1 tub", "400 g". `packG`: the pack in the shop they chose. */
export function shopAmount({ id, grams }: Buy, packG?: number): string {
  const u = UNITS[id];
  if (!u) return grams === null ? 'a little' : weight(round50(grams));
  const n = grams === null ? 1 : count(grams, u, u.pack ? packG : undefined);
  return `${n} ${n === 1 ? u.one : u.many}`;
}

/** What the meals really use, when the amount to buy doesn't say it. */
export const shopNeed = ({ id, grams }: Buy): string | null => (!UNITS[id] ? null : grams === null ? 'You only need a little' : id === 'eggs' ? null : `You need ${weight(grams)}`);
