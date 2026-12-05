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
import { askClaude, type ClaudeUsage } from './claude';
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

async function searchPexels(query: string): Promise<Candidate[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const res = await fetch(`https://api.pexels.com/v1/search?per_page=${CANDIDATES_PER_SEARCH}&query=${encodeURIComponent(query)}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Pexels search failed (${res.status})`);
  const body = (await res.json()) as { photos?: { id: number; url: string; alt?: string; photographer?: string; src: { medium: string; large2x: string } }[] };
  return (body.photos ?? []).map((p) => ({ source: 'pexels', id: String(p.id), preview: p.src.medium, full: p.src.large2x, pageUrl: p.url, photographer: p.photographer ?? null, description: p.alt ?? '' }));
}

async function searchPixabay(query: string): Promise<Candidate[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const url = `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query.slice(0, 100))}&image_type=photo&category=food&safesearch=true&per_page=${CANDIDATES_PER_SEARCH}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Pixabay search failed (${res.status})`);
  const body = (await res.json()) as { hits?: { id: number; pageURL: string; tags: string; webformatURL: string; largeImageURL: string; user?: string }[] };
  return (body.hits ?? []).map((h) => ({ source: 'pixabay', id: String(h.id), preview: h.webformatURL, full: h.largeImageURL, pageUrl: h.pageURL, photographer: h.user ?? null, description: h.tags }));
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

const PickSchema = z.object({ best_index: z.number(), reason: z.string() });

const EXACT = `You check stock photos for recipes in a client's meal plan. Pick the one photo that a client would agree shows this dish: the same main protein, the same main carbohydrate (or none), and a similar finished plate. Small differences in garnish or vegetables are fine.

Reject a photo if it shows any food the client can't eat (it would mislead them), if it is mainly raw ingredients rather than the cooked dish, if it shows a different dish (e.g. a burger in a bun for a bunless patty, pasta for rice), or if it has text, logos or watermarks. If no photo qualifies, answer -1.`;

type ImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

/** Downloads a small preview to show Claude (stock sites block Claude fetching URLs itself). */
async function previewData(c: Candidate): Promise<{ media_type: ImageType; data: string } | null> {
  try {
    const res = await fetch(c.preview, { signal: AbortSignal.timeout(10_000) });
    const type = (res.headers.get('content-type') ?? '').split(';')[0] as ImageType;
    if (!res.ok || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return null;
    return { media_type: type, data: Buffer.from(await res.arrayBuffer()).toString('base64') };
  } catch {
    return null;
  }
}

async function pickPhoto(r: Recipe, all: Candidate[], rules: FoodRules): Promise<{ index: number; usage: ClaudeUsage | null; candidates: Candidate[] }> {
  const avoid = [...rules.excludedTags, ...rules.excludedTerms].join(', ') || 'nothing';
  const loaded = await Promise.all(all.map(previewData));
  const candidates = all.filter((_, i) => loaded[i]);
  const images = loaded.filter((x): x is NonNullable<typeof x> => !!x);
  if (!candidates.length) return { index: -1, usage: null, candidates };
  const content = [
    ...images.flatMap((img, i) => [
      { type: 'text' as const, text: `Photo ${i}:` },
      { type: 'image' as const, source: { type: 'base64' as const, ...img } },
    ]),
    { type: 'text' as const, text: `Recipe: ${r.name}\nIngredients and method: ${recipeIngredientsLine(r)}. ${r.method}\nThe client can't eat: ${avoid}\n\nWhich photo (0–${candidates.length - 1}) shows this dish? Answer -1 if none do.` },
  ];
  const { data, usage } = await askClaude({ system: EXACT, prompt: content, schema: PickSchema, effort: 'low', maxTokens: 4000 });
  const index = Number.isInteger(data.best_index) && data.best_index >= 0 && data.best_index < candidates.length ? data.best_index : -1;
  return { index, usage, candidates };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function storePhoto(admin: Admin, planId: string, r: Recipe, c: Candidate): Promise<string> {
  const res = await fetch(c.full, { signal: AbortSignal.timeout(20_000) });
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
  is_drink_or_dessert: z.boolean(),
  shows_text_or_watermark: z.boolean(),
  matches_recipe: z.boolean(),
});

const STRICT = `You are the final check on a stock photo for a recipe in a client's meal plan. Be strict: when in doubt, it does not match.

List the foods you can actually see. Then say whether the recipe's main protein is clearly visible, whether its main carbohydrate is clearly visible (answer true if the recipe has none), whether the photo is a drink, smoothie, shake or dessert, and whether it has text, logos or watermarks.

matches_recipe is true only if a client reading the recipe would agree this photo shows that dish: same main protein, same main carbohydrate, a similar cooked plate. A photo of raw ingredients, a different dish, or a drink for a solid meal never matches.`;

/** The strict second look at one photo. True only when it clearly shows the dish. */
export async function verifyPhoto(r: Recipe, c: Candidate, usage: ClaudeUsage[]): Promise<boolean> {
  const img = await previewData(c);
  if (!img) return false;
  const name = (id: string | null) => (id ? (INGREDIENT_BY_ID.get(id)?.name ?? id) : 'none');
  const { data, usage: u } = await askClaude({
    system: STRICT,
    prompt: [
      { type: 'image' as const, source: { type: 'base64' as const, ...img } },
      { type: 'text' as const, text: `Recipe: ${r.name}\nMain protein: ${name(r.mainProteinId)}\nMain carbohydrate: ${name(r.mainCarbId)}\nIngredients and method: ${recipeIngredientsLine(r)}. ${r.method}` },
    ],
    schema: VerifySchema, effort: 'low', maxTokens: 2000,
  });
  usage.push(u);
  return data.matches_recipe && data.main_protein_visible && data.main_carb_visible && !data.is_drink_or_dessert && !data.shows_text_or_watermark;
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
 * other photos it looked at as alternatives for the review screen. photo is
 * null when nothing passed the strict check.
 */
export async function findPhoto(admin: Admin, planId: string, r: Recipe, rules: FoodRules, usage: ClaudeUsage[]): Promise<PhotoSearch> {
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
  for (const q of queriesFor(r)) {
    const found = [...(await searchPexels(q).catch(() => [])), ...(await searchPixabay(q))];
    let candidates = found.filter((c) => !seen.has(`${c.source}${c.id}`)).slice(0, 8);
    candidates.forEach((c) => seen.add(`${c.source}${c.id}`));
    addOptions(candidates);
    // Up to two picks per search: if the first fails the strict look, pick again without it.
    for (let attempt = 0; attempt < 2 && candidates.length; attempt++) {
      const pick = await pickPhoto(r, candidates, rules);
      if (pick.usage) usage.push(pick.usage);
      if (pick.index < 0) break;
      const c = pick.candidates[pick.index];
      if (await verifyPhoto(r, c, usage)) {
        return { photo: { url: await storePhoto(admin, planId, r, c), source: c.source, sourceId: c.id, pageUrl: c.pageUrl, photographer: c.photographer }, options };
      }
      candidates = pick.candidates.filter((x) => x !== c);
    }
  }
  return { photo: null, options };
}

/** Stores a photo the coach chose from the alternatives (or uploaded) and returns it. */
export async function storeChosenOption(admin: Admin, planId: string, r: Recipe, o: PhotoOption): Promise<ChosenPhoto> {
  // Uploads and library photos are already in our storage.
  if (o.source === 'upload' || o.source === 'library' || o.full.includes(`/${PHOTO_BUCKET}/`)) {
    return { url: o.full, source: o.source, sourceId: o.id, pageUrl: o.pageUrl, photographer: o.photographer };
  }
  const url = await storePhoto(admin, planId, r, { ...o, description: '' });
  return { url, source: o.source, sourceId: o.id, pageUrl: o.pageUrl, photographer: o.photographer };
}

/** Records the coach's verdict on a photo, so the app reuses or avoids it next time. */
export async function rememberPhoto(admin: Admin, r: Recipe, p: Pick<ChosenPhoto, 'url' | 'source' | 'sourceId'>, verdict: 'approved' | 'rejected'): Promise<void> {
  await admin.from('meal_photo_library').upsert({
    dish_key: dishKey(r.name), food_key: foodKey(r), recipe_name: r.name, url: p.url, source: p.source, source_id: p.sourceId, verdict,
  }, { onConflict: 'dish_key,source,source_id' });
}
