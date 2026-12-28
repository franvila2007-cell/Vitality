// Reads a price list from a shop: either our own sheet filled in, or whatever
// they export themselves (CSV, or cells pasted from Excel). Every line is shown
// to the coach before anything is saved, and nothing is filled in by guessing:
// a line without a clear food, pack or price says what's missing. Pure.
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';
import type { Ingredient } from '@/lib/mealPlan/ingredientTypes';
import { plain } from '@/lib/clientPlan/foods';

export type PriceRow = {
  line: number; product: string;
  foodId: string | null;
  /** from our own sheet, or only one food fits the name. Otherwise the coach has to look. */
  sure: boolean;
  packG: number | null; byWeight: boolean; cents: number | null;
};

const SHEET = ['food_id', 'food', 'your_product_name', 'pack_size', 'price_eur'];
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const packHint = (i: Ingredient) => (i.id === 'eggs' || i.id === 'egg_whites' ? 'e.g. 12 eggs' : i.state === 'canned_drained' ? 'e.g. 240 g drained' : i.id.endsWith('_oil') || i.id.startsWith('milk') ? 'e.g. 1 l' : 'e.g. 500 g, or "per kg"');

/** The sheet a shop fills in: one line per food our recipes use. */
export function priceSheet(): string {
  const rows = [...INGREDIENT_BY_ID.values()].map((i) => [i.id, `${plain(i.name).replace(/^./, (c) => c.toUpperCase())} (${packHint(i)})`, '', '', '']);
  return [SHEET, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Splits CSV, semicolon CSV or cells pasted from Excel. */
export function parseTable(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const head = t.slice(0, t.indexOf('\n') < 0 ? t.length : t.indexOf('\n'));
  const sep = ['\t', ';', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [[]];
  let value = '';
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') value += c; else if (t[i + 1] === '"') { value += c; i++; } else quoted = false; }
    else if (c === '"' && !value.trim()) { quoted = true; value = ''; }
    else if (c === sep) { rows.at(-1)!.push(value.trim()); value = ''; }
    else if (c === '\n') { rows.at(-1)!.push(value.trim()); value = ''; rows.push([]); }
    else value += c;
  }
  rows.at(-1)!.push(value.trim());
  return rows.filter((r) => r.some(Boolean));
}

/** "€2.95", "2,95", "2.95 EUR" → 295 */
export function parseCents(text: string): number | null {
  const m = /^(?:€|eur)?\s*(\d{1,4})(?:[.,](\d{1,2}))?\s*(?:€|eur|euros?)?(?:\s*(?:\/|per)\s*kg)?$/i.exec(text.trim());
  const cents = m ? Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0')) : 0;
  return cents > 0 ? cents : null;
}

const EGG_G = 50;
/** "500g", "1.5 kg", "6 x 125 g", "12 eggs", "per kg" → grams. Oil weighs less than water; milk is close enough. */
export function parsePack(text: string, foodId: string | null): { packG: number; byWeight: boolean } | null {
  const t = text.toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  if (/(per|\/)\s*(1\s*)?kg\b/.test(t) || /^(kg|loose)$/.test(t.trim())) return { packG: 1000, byWeight: true };
  if (foodId === 'eggs') {
    const n = /(\d+)\s*(?:x\s*)?(?:eggs?|pcs|pieces|pack|s\b|$)|(?:x|pack of)\s*(\d+)/.exec(t.trim());
    const count = Number(n?.[1] ?? n?.[2]);
    if (count >= 1 && count <= 60) return { packG: count * EGG_G, byWeight: false };
  }
  const m = /(?:(\d+)\s*[x×*]\s*)?(\d+(?:\.\d+)?)\s*(kg|kilos?|g|gr|grams?|ml|cl|l|lt|ltr|litres?)\b/.exec(t);
  if (!m) return null;
  const unit = m[3];
  const size = Number(m[2]) * (/^k/.test(unit) || /^l/.test(unit) ? 1000 : unit === 'cl' ? 10 : 1);
  const grams = Math.round((Number(m[1] ?? 1) * size) * (/^(ml|cl|l)/.test(unit) && foodId?.endsWith('_oil') ? 0.92 : 1));
  return grams >= 1 && grams <= 50_000 ? { packG: grams, byWeight: false } : null;
}

const fold = (w: string) => w.replace(/(oes|ies)$/, (e) => (e === 'oes' ? 'o' : 'y')).replace(/([^s])s$/, '$1');
const words = (s: string) => s.toLowerCase().replace(/yogurt/g, 'yoghurt').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(Boolean).map(fold);
/** A product with one of these is something else, unless the food's own name has it: orange juice isn't an orange. */
const NOT_THE_FOOD = new Set(words('nuggets sauce soup crisps chips juice drink flavour flavoured pie pizza sandwich burger sausage breaded battered ready cake biscuit ice cream dog cat pet food spread paste marinated smoked dried powder snack bar cereal jam yoghurt chocolate milk butter oil vinegar bread seasoning stock cube baby pickled fried salad lasagne ravioli kiev shampoo tinned canned tin chopped'));
const PHRASES = [...INGREDIENT_BY_ID.values()].flatMap((i) => [plain(i.name), ...i.aliases].map((p) => ({ id: i.id, food: plain(i.name), words: words(p) })));

/** The library food a product name points at. sure is false when several foods fit equally well. */
export function matchFood(product: string): { foodId: string; sure: boolean } | null {
  const has = new Set(words(product));
  const fits = PHRASES.filter((p) => p.words.length && p.words.every((w) => has.has(w)) && [...has].every((w) => !NOT_THE_FOOD.has(w) || p.words.includes(w)));
  const best = Math.max(0, ...fits.map((p) => p.words.length));
  const top = [...new Set(fits.filter((p) => p.words.length === best).map((p) => p.id))];
  // "Eggs" is a word for egg whites too, but it's the whole name of eggs.
  const named = [...new Set(fits.filter((p) => p.words.length === best && words(p.food).join() === p.words.join()).map((p) => p.id))];
  const pick = named.length === 1 ? named : top;
  return pick.length ? { foodId: pick[0], sure: pick.length === 1 } : null;
}

const column = (head: string[], re: RegExp) => head.findIndex((h) => re.test(h));

export function readPriceFile(text: string): PriceRow[] {
  const table = parseTable(text);
  if (table.length < 2) return [];
  const head = table[0].map((h) => h.toLowerCase());
  const id = column(head, /^food_id$/);
  const name = id >= 0 ? column(head, /^your_product_name$/) : column(head, /product|description|name|item/);
  const pack = column(head, /pack|size|weight|unit|uom|qty/);
  const price = column(head, /price|retail|rrp|€|eur/);
  if (name < 0 || price < 0) return [];
  return table.slice(1).flatMap((r, i): PriceRow[] => {
    const own = id >= 0 && INGREDIENT_BY_ID.has(r[id]) ? r[id] : null;
    const product = r[name] || (own ? plain(INGREDIENT_BY_ID.get(own)!.name) : '');
    // Our sheet lists every food: the lines a shop left empty aren't mistakes.
    if (!product || (own && !r[price])) return [];
    const match = own ? { foodId: own, sure: true } : matchFood(product);
    const size = (pack >= 0 ? parsePack(r[pack] ?? '', match?.foodId ?? null) : null) ?? parsePack(product, match?.foodId ?? null) ?? (/kg/i.test(r[price] ?? '') ? { packG: 1000, byWeight: true } : null);
    return [{ line: i + 2, product: product.slice(0, 120), foodId: match?.foodId ?? null, sure: match?.sure ?? false, packG: size?.packG ?? null, byWeight: size?.byWeight ?? false, cents: parseCents(r[price] ?? '') }];
  });
}

const perKg = (r: PriceRow) => r.cents! / r.packG!;
export const isComplete = (r: PriceRow) => !!r.foodId && !!r.packG && !!r.cents;
/** Every certain, complete line, each brand once: the best value where a name comes twice. Returns their line numbers. */
export function suggested(rows: PriceRow[]): number[] {
  const best = new Map<string, PriceRow>();
  for (const r of rows) {
    const key = `${r.foodId}|${r.product}`;
    if (r.sure && isComplete(r) && (!best.has(key) || perKg(r) < perKg(best.get(key)!))) best.set(key, r);
  }
  return [...best.values()].map((r) => r.line);
}
