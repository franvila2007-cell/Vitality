// Stock photos for meal-plan recipes. For each recipe:
//   1. a photo the coach already approved for this exact dish is reused;
//   2. otherwise search the stock libraries (Pexels when a key is set, then
//      Pixabay), skipping photos the coach rejected for this dish or this
//      protein + carb, and have Claude pick the best one;
//   3. a second, strict look checks the picked photo really shows the dish's
//      main protein and carb (egg toast must show eggs and bread — never a
//      smoothie). A photo that fails is dropped and the next one is tried.
// The chosen photo is copied into Supabase Storage so its link never
// expires. When nothing passes, the recipe gets no photo and the plan can't
// be approved until the coach picks one on the review screen, from the
// alternatives saved here or an upload. AI images are never used.
// Both libraries' licences allow free commercial use without attribution.
// Server-only.
import * as z from 'zod/v4';
import type { createAdminClient } from '@/lib/supabase/admin';
import { askClaude, PHOTO_MODEL, type ClaudeUsage } from './claude';
import type { FoodRules } from './intake';
import { recipeIngredientsLine } from './gammaContent';
import type { Recipe } from './recipes';
import { INGREDIENT_BY_ID } from './nutrition';

type Admin = ReturnType<typeof createAdminClient>;

export const PHOTO_BUCKET = 'meal-plan-photos';

export type ChosenPhoto = {
  /** Permanent copy in Supabase Storage — what goes into the plan */
  url: string;
  source: 'pexels' | 'pixabay' | 'upload' | 'library';
  sourceId: string;
  pageUrl: string;
  photographer: string | null;
  /** 'close' = the right kind of dish but not an exact match: used, and flagged for a glance. Absent = exact or the coach's choice. */
  match?: 'close';
};

type Candidate = { source: ChosenPhoto['source']; id: string; preview: string; full: string; pageUrl: string; photographer: string | null; description: string };

/** A photo the coach can swap in on the review screen. */
export type PhotoOption = Omit<Candidate, 'description'>;

/** Same dish, whatever the meal: "Dinner — Garlic Prawns & Rice" → "garlic prawns rice". */
export const dishKey = (name: string) =>
  name.toLowerCase().replace(/^(breakfast|lunch|dinner)\s*[—–-]\s*/, '').replace(/\b(with|and|on|in|the|a)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** Same main protein + carb, e.g. "chicken_thigh|white_rice". */
export const foodKey = (r: Pick<Recipe, 'mainProteinId' | 'mainCarbId'>) => `${r.mainProteinId}|${r.mainCarbId ?? ''}`;

const MAX_OPTIONS = 12;

const CANDIDATES_PER_SEARCH = 10;

async function searchPexels(query: string, count = CANDIDATES_PER_SEARCH): Promise<Candidate[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const res = await fetch(`https://api.pexels.com/v1/search?per_page=${count}&query=${encodeURIComponent(query)}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Pexels search failed (${res.status})`);
  const body = (await res.json()) as { photos?: { id: number; url: string; alt?: string; photographer?: string; src: { medium: string; large2x: string } }[] };
  return (body.photos ?? []).map((p) => ({ source: 'pexels', id: String(p.id), preview: p.src.medium, full: p.src.large2x, pageUrl: p.url, photographer: p.photographer ?? null, description: p.alt ?? '' }));
}

async function searchPixabay(query: string, count = CANDIDATES_PER_SEARCH): Promise<Candidate[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const url = `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query.slice(0, 100))}&image_type=photo&category=food&safesearch=true&per_page=${count}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Pixabay search failed (${res.status})`);
  const body = (await res.json()) as { hits?: { id: number; pageURL: string; tags: string; webformatURL: string; largeImageURL: string; user?: string }[] };
  return (body.hits ?? []).map((h) => ({ source: 'pixabay', id: String(h.id), preview: h.webformatURL, full: h.largeImageURL, pageUrl: h.pageURL, photographer: h.user ?? null, description: h.tags }));
}

/** Pixabay's image links stop working after 24 hours, so look them up again by id when needed (kept for 6 hours). */
const pixabayCache = new Map<string, { at: number; preview: string; full: string }>();
export async function freshPixabay(id: string): Promise<{ preview: string; full: string } | null> {
  const hit = pixabayCache.get(id);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit;
  const key = process.env.PIXABAY_API_KEY;
  if (!key || !/^\d+$/.test(id)) return null;
  const res = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&id=${id}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const h = ((await res.json()) as { hits?: { webformatURL: string; largeImageURL: string }[] }).hits?.[0];
  if (!h) return null;
  const fresh = { at: Date.now(), preview: h.webformatURL, full: h.largeImageURL };
  pixabayCache.set(id, fresh);
  return fresh;
}

/**
 * Search terms from most to least specific: the model's description, the
 * dish name, then just the main protein and carbohydrate ("salmon rice"),
 * which stock libraries match far more often.
 */
function queriesFor(r: Recipe): string[] {
  const name = r.name.replace(/\b(with|and|on|in)\b/gi, ' ').replace(/[^a-z\s]/gi, ' ').replace(/\s+/g, ' ').trim();
  const word = (id: string | null) => (id ? (INGREDIENT_BY_ID.get(id)?.aliases[0] ?? '') : '');
  const basic = `${word(r.mainProteinId)} ${word(r.mainCarbId)}`.trim();
  return Array.from(new Set([r.photoQuery, name, basic].map((q) => q.trim()).filter(Boolean)));
}

/**
 * Vitality plans: two or three plain food words at a time, which is what stock
 * libraries understand, always with the main food in them and the biggest vegetable.
 */
function sturdyQueries(r: Recipe): string[] {
  const word = (id: string | null) => (id ? (INGREDIENT_BY_ID.get(id)?.aliases[0] ?? '') : '');
  const veg = [...r.fit.items].filter((i) => ['veg', 'fruit'].includes(INGREDIENT_BY_ID.get(i.ingredientId)?.category ?? '')).sort((a, b) => b.grams - a.grams)[0]?.ingredientId ?? null;
  const [protein, carb, green] = [word(r.mainProteinId), word(r.mainCarbId), word(veg)];
  const own = queriesFor(r);
  return Array.from(new Set([own[0], `${protein} ${carb} ${green}`, `${protein} ${carb}`, `${protein} ${green}`].map((q) => q.replace(/\s+/g, ' ').trim()).filter(Boolean)));
}

const PickSchema = z.object({ best_index: z.number(), reason: z.string() });

const EXACT = `You check stock photos for recipes in a client's meal plan. Pick the one photo that a client would agree shows this dish: the same main protein, the same main carbohydrate (or none), and a similar finished plate. Small differences in garnish or vegetables are fine.

If none is exact, pick the closest: the same kind of dish (a smoothie for a smoothie, an egg breakfast for an egg breakfast, a meat-and-grain plate for a meat-and-grain plate), ideally with the same main protein.

Never pick a photo that shows food the client can't eat, has text, logos or watermarks, is mainly raw ingredients, or is a different kind of dish (a drink for a solid meal, a dessert for a savoury dish). If every photo is like that, answer -1.`;

/** Vitality plans: said on top of EXACT, so the nearest photo wins when none is exact. */
const NEAREST = `

Compare every photo in this order: 1. the same main protein, cut and cooked the same way (sliced breast, mince, a whole fillet); 2. the same main carbohydrate in the same form (mashed, roasted, on toast, in a bowl); 3. the same colours and main vegetable; 4. one finished portion on a plate or in a bowl, seen close up. A photo of a table full of dishes, or with another carbohydrate next to it such as chips, loses to one without.`;

type ImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

/**
 * Vitality plans only (`sturdy`); gym plans download exactly as they always have.
 * The stock site answers 429 when several photos are asked for at once, so wait and ask again.
 */
async function fetchPhoto(url: string, ms: number, sturdy: boolean): Promise<Response> {
  const get = () => fetch(url, { signal: AbortSignal.timeout(ms) });
  let res = await get();
  if (!sturdy) return res;
  for (const wait of [2000, 5000, 10_000]) {
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((done) => setTimeout(done, wait + Math.random() * 1000));
    res = await get();
  }
  return res;
}

/** What the file really is, from its first bytes: the stock site labels some JPEGs as PNG, which Claude refuses. */
export function imageTypeOf(b: Uint8Array): ImageType | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && text(1, 4) === 'PNG') return 'image/png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  if (text(0, 4) === 'GIF8') return 'image/gif';
  return null;
}

/** Downloads a small preview to show Claude (stock sites block Claude fetching URLs itself). */
async function previewData(c: Candidate, sturdy: boolean): Promise<{ media_type: ImageType; data: string } | null> {
  try {
    const res = await fetchPhoto(c.preview, 10_000, sturdy);
    const type = (res.headers.get('content-type') ?? '').split(';')[0] as ImageType;
    if (!res.ok || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return { media_type: (sturdy && imageTypeOf(bytes)) || type, data: bytes.toString('base64') };
  } catch {
    return null;
  }
}

async function pickPhoto(r: Recipe, all: Candidate[], rules: FoodRules, sturdy: boolean): Promise<{ index: number; usage: ClaudeUsage | null; candidates: Candidate[] }> {
  const avoid = [...rules.excludedTags, ...rules.excludedTerms].join(', ') || 'nothing';
  const loaded = await Promise.all(all.map((c) => previewData(c, sturdy)));
  const candidates = all.filter((_, i) => loaded[i]);
  const images = loaded.filter((x): x is NonNullable<typeof x> => !!x);
  if (!candidates.length) return { index: -1, usage: null, candidates };
  const content = [
    ...images.flatMap((img, i) => [
      { type: 'text' as const, text: `Photo ${i}:` },
      { type: 'image' as const, source: { type: 'base64' as const, ...img } },
    ]),
    { type: 'text' as const, text: `Recipe: ${r.name}\nIngredients and method: ${recipeIngredientsLine(r)}. ${r.method}\nThe client can't eat: ${avoid}\n\nWhich photo (0–${candidates.length - 1}) shows this dish, or comes closest? Answer -1 only if none is usable.` },
  ];
  const { data, usage } = await askClaude({ model: PHOTO_MODEL, system: sturdy ? EXACT + NEAREST : EXACT, prompt: content, schema: PickSchema, effort: 'low', maxTokens: 4000 });
  const index = Number.isInteger(data.best_index) && data.best_index >= 0 && data.best_index < candidates.length ? data.best_index : -1;
  return { index, usage, candidates };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function storePhoto(admin: Admin, planId: string, r: Recipe, c: Candidate, sturdy = false): Promise<string> {
  const res = await fetchPhoto(c.full, 20_000, sturdy);
  if (!res.ok) throw new Error(`Couldn't download photo ${c.source} ${c.id} (${res.status})`);
  const type = res.headers.get('content-type') ?? 'image/jpeg';
  if (!type.startsWith('image/')) throw new Error(`Photo ${c.source} ${c.id} is not an image`);
  const path = `${planId}/${slug(r.name)}-${c.source}-${c.id}.${type.includes('png') ? 'png' : 'jpg'}`;
  const { error } = await admin.storage.from(PHOTO_BUCKET).upload(path, await res.arrayBuffer(), { contentType: type, upsert: true });
  if (error) throw error;
  return admin.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

const VerifySchema = z.object({
  foods_visible: z.array(z.string()),
  main_protein_visible: z.boolean(),
  main_carb_visible: z.boolean(),
  shows_text_or_watermark: z.boolean(),
  shows_food_client_cannot_eat: z.boolean(),
  same_kind_of_dish: z.boolean(),
  matches_recipe: z.boolean(),
});

export type PhotoGrade = 'exact' | 'close' | 'wrong';

const STRICT = `You are the final check on a stock photo for a recipe in a client's meal plan.

List the foods you can actually see. Then answer:
- main_protein_visible / main_carb_visible: is the recipe's main protein / carbohydrate clearly visible? (true if the recipe has none; for a smoothie or shake, true if the drink plausibly contains it)
- shows_text_or_watermark: text, logos or watermarks on the photo
- shows_food_client_cannot_eat: any visible food from the client's can't-eat list
- same_kind_of_dish: would a client accept it as roughly this kind of meal? A smoothie for a smoothie, an egg breakfast for an egg breakfast, a meat-or-fish-and-grain plate for a meat-or-fish-and-grain recipe. False for a drink or dessert in place of a solid meal, a solid meal in place of a drink, raw ingredients, or an obviously different dish (egg toast vs a smoothie, a burger vs a rice bowl).
- matches_recipe: true only if a client reading the recipe would say this IS the dish: same main protein, same main carbohydrate, similar finished plate. Be strict here.`;

const WRONG = { grade: 'wrong' as PhotoGrade, shown: 0 };
/**
 * The second look at one photo: 'exact' when it clearly is the dish, 'close'
 * when it's the right kind of dish (fine to use, flagged for a glance),
 * 'wrong' when it must not be used.
 */
export async function verifyPhoto(r: Recipe, c: Candidate, usage: ClaudeUsage[], rules?: FoodRules, sturdy = false): Promise<{ grade: PhotoGrade; /** 3 when both main foods can be seen, 2 for only the protein, 1 for only the carbohydrate */ shown: number }> {
  const img = await previewData(c, sturdy);
  if (!img) return WRONG;
  const avoid = rules ? [...rules.excludedTags, ...rules.excludedTerms].join(', ') || 'nothing' : 'nothing';
  const name = (id: string | null) => (id ? (INGREDIENT_BY_ID.get(id)?.name ?? id) : 'none');
  const { data, usage: u } = await askClaude({
    model: PHOTO_MODEL,
    system: STRICT,
    prompt: [
      { type: 'image' as const, source: { type: 'base64' as const, ...img } },
      { type: 'text' as const, text: `Recipe: ${r.name}\nMain protein: ${name(r.mainProteinId)}\nMain carbohydrate: ${name(r.mainCarbId)}\nIngredients and method: ${recipeIngredientsLine(r)}. ${r.method}\nThe client can't eat: ${avoid}` },
    ],
    schema: VerifySchema, effort: 'low', maxTokens: 2000,
  });
  usage.push(u);
  if (data.shows_text_or_watermark || data.shows_food_client_cannot_eat || !data.same_kind_of_dish) return WRONG;
  return { grade: data.matches_recipe && data.main_protein_visible && data.main_carb_visible ? 'exact' : 'close', shown: Number(data.main_protein_visible) * 2 + Number(data.main_carb_visible) };
}

/** What the coach has said about photos for this dish before. */
async function libraryFor(admin: Admin, r: Recipe) {
  const { data } = await admin.from('meal_photo_library').select('dish_key, food_key, url, source, source_id, verdict, created_at')
    .or(`dish_key.eq.${JSON.stringify(dishKey(r.name))},food_key.eq.${JSON.stringify(foodKey(r))}`)
    .order('created_at', { ascending: false });
  const rows = data ?? [];
  const blocked = new Set(rows.filter((x) => x.verdict === 'rejected').map((x) => `${x.source}${x.source_id}`));
  const approvedSameDish = rows.find((x) => x.verdict === 'approved' && x.dish_key === dishKey(r.name) && !blocked.has(`${x.source}${x.source_id}`));
  const approvedSimilar = rows.filter((x) => x.verdict === 'approved' && x.dish_key !== dishKey(r.name) && !blocked.has(`${x.source}${x.source_id}`));
  return { blocked, approvedSameDish, approvedSimilar };
}

export type PhotoSearch = { photo: ChosenPhoto | null; options: PhotoOption[] };

/**
 * Finds, checks and stores a stock photo of this exact dish, and returns the
 * other photos it looked at as alternatives for the review screen. When no
 * exact photo exists it falls back to the closest usable one (match: 'close');
 * photo is null only when nothing usable was found at all.
 * `sturdy` (Vitality plans): retries refused downloads, and one failing photo or search never loses the others.
 */
export async function findPhoto(admin: Admin, planId: string, r: Recipe, rules: FoodRules, usage: ClaudeUsage[], sturdy = false): Promise<PhotoSearch> {
  const lib = await libraryFor(admin, r);
  const options: PhotoOption[] = [];
  const addOptions = (cs: Candidate[]) => {
    for (const c of cs) if (options.length < MAX_OPTIONS && !options.some((o) => o.source === c.source && o.id === c.id)) options.push({ source: c.source, id: c.id, preview: c.preview, full: c.full, pageUrl: c.pageUrl, photographer: c.photographer });
  };
  // Photos the coach approved for dishes with the same protein + carb are good alternatives.
  addOptions(lib.approvedSimilar.map((x) => ({ source: x.source as ChosenPhoto['source'], id: x.source_id, preview: x.url, full: x.url, pageUrl: x.url, photographer: null, description: '' })));
  if (lib.approvedSameDish) {
    const x = lib.approvedSameDish;
    return { photo: { url: x.url, source: x.source as ChosenPhoto['source'], sourceId: x.source_id, pageUrl: x.url, photographer: null }, options };
  }

  const seen = new Set<string>(lib.blocked);
  let close: Candidate | null = null;
  let shown = -1;
  // For a gym plan any error ends the search, as before. For a Vitality plan it's logged and the search goes on.
  const orElse = <T,>(work: Promise<T>, fallback: T): Promise<T> => (sturdy
    ? work.catch((err) => { console.error('meal plan photo step failed', { planId, recipe: r.name, message: err instanceof Error ? err.message : String(err) }); return fallback; })
    : work);
  for (const q of sturdy ? sturdyQueries(r) : queriesFor(r)) {
    // Vitality plans: twice as many to choose from, and no more searching once a near match shows both main foods.
    if (sturdy && close && shown === 3) break;
    const count = sturdy ? 20 : undefined;
    const pexels = await searchPexels(q, count).catch(() => []);
    const found = [...(sturdy ? pexels.slice(0, 8) : pexels), ...(await orElse(searchPixabay(q, count), []))];
    let candidates = found.filter((c) => !seen.has(`${c.source}${c.id}`)).slice(0, sturdy ? 16 : 8);
    candidates.forEach((c) => seen.add(`${c.source}${c.id}`));
    addOptions(candidates);
    // Up to two picks per search: if the first fails the strict look, pick again without it.
    for (let attempt = 0; attempt < 2 && candidates.length; attempt++) {
      const pick = await orElse(pickPhoto(r, candidates, rules, sturdy), { index: -1, usage: null, candidates });
      if (pick.usage) usage.push(pick.usage);
      if (pick.index < 0) break;
      const c = pick.candidates[pick.index];
      const look = await orElse(verifyPhoto(r, c, usage, rules, sturdy), WRONG);
      const { grade } = look;
      if (grade === 'exact') {
        const url = await orElse<string | null>(storePhoto(admin, planId, r, c, sturdy), null);
        if (url) return { photo: { url, source: c.source, sourceId: c.id, pageUrl: c.pageUrl, photographer: c.photographer }, options };
      }
      // Gym plans keep the first near match, as before; Vitality plans keep the nearest.
      if (grade === 'close' && (!close || (sturdy && look.shown > shown))) { close = c; shown = look.shown; }
      candidates = pick.candidates.filter((x) => x !== c);
    }
  }
  // No exact photo anywhere: use the closest one (flagged on the review screen),
  // or one the coach approved for a dish with the same protein + carb.
  if (close) {
    const url = await orElse<string | null>(storePhoto(admin, planId, r, close, sturdy), null);
    if (url) return { photo: { url, source: close.source, sourceId: close.id, pageUrl: close.pageUrl, photographer: close.photographer, match: 'close' }, options };
  }
  const similar = lib.approvedSimilar[0];
  if (similar) {
    return { photo: { url: similar.url, source: similar.source as ChosenPhoto['source'], sourceId: similar.source_id, pageUrl: similar.url, photographer: null, match: 'close' }, options };
  }
  return { photo: null, options };
}

/** Stores a photo the coach chose from the alternatives (or uploaded) and returns it. */
export async function storeChosenOption(admin: Admin, planId: string, r: Recipe, o: PhotoOption): Promise<ChosenPhoto> {
  // Uploads and library photos are already in our storage.
  if (o.source === 'upload' || o.source === 'library' || o.full.includes(`/${PHOTO_BUCKET}/`)) {
    return { url: o.full, source: o.source, sourceId: o.id, pageUrl: o.pageUrl, photographer: o.photographer };
  }
  const full = o.source === 'pixabay' ? ((await freshPixabay(o.id))?.full ?? o.full) : o.full;
  const url = await storePhoto(admin, planId, r, { ...o, full, description: '' });
  return { url, source: o.source, sourceId: o.id, pageUrl: o.pageUrl, photographer: o.photographer };
}

/** Records the coach's verdict on a photo, so the app reuses or avoids it next time. */
export async function rememberPhoto(admin: Admin, r: Recipe, p: Pick<ChosenPhoto, 'url' | 'source' | 'sourceId'>, verdict: 'approved' | 'rejected'): Promise<void> {
  await admin.from('meal_photo_library').upsert({
    dish_key: dishKey(r.name), food_key: foodKey(r), recipe_name: r.name, url: p.url, source: p.source, source_id: p.sourceId, verdict,
  }, { onConflict: 'dish_key,source,source_id' });
}
