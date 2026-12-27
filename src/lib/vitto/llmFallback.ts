// LLM fallback for Vitto — only invoked when the local rule/fuzzy parser
// (parser.ts) can't confidently resolve some part of a message. Its job is
// narrow on purpose: turn messy/typo'd/slang text into clean, plain-English
// food phrases with quantities. It does NOT invent calorie/macro numbers —
// the cleaned text is re-run through the exact same local FOOD_DB lookup,
// so logged macros always come from the coach's real food database, never
// from the model. This keeps the common case free (most messages resolve
// locally) and keeps numbers trustworthy even when the model is used.
import Anthropic from '@anthropic-ai/sdk';

// Claude sometimes wraps a "JSON only" response in a markdown code fence
// anyway — strip that before parsing rather than let it silently fail.
function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return JSON.parse(fenced[1]);
  // A fence with a note after it, or a sentence before it: keep just the object.
  const from = trimmed.indexOf('{'), to = trimmed.lastIndexOf('}');
  return JSON.parse(from !== -1 && to > from ? trimmed.slice(from, to + 1) : trimmed);
}

const SYSTEM_PROMPT = `You normalize messy natural-language food-log messages into clean, plain English food phrases with quantities, for a downstream keyword matcher.

Rules:
- Fix typos, slang, and abbreviations (e.g. "chikn" -> "chicken", "sm" -> "small", "n" -> "and").
- Preserve every quantity, weight (g/kg/ml/l), and count exactly as given or as the clear intended value — never invent or guess a specific number that wasn't implied.
- Preserve every distinct food item mentioned.
- Output ONLY the rewritten phrase, nothing else — no explanation, no punctuation commentary, no quotes around it.
- If the text doesn't seem to describe food/drink at all, output exactly: NONE`;

export async function llmAssistParse(text: string, apiKey: string): Promise<string | null> {
  try {
    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 150,
      temperature: 0,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: text }],
    });
    const block = msg.content[0];
    if (!block || block.type !== 'text') return null;
    const cleaned = block.text.trim();
    if (!cleaned || cleaned.toUpperCase() === 'NONE') return null;
    return cleaned;
  } catch (err) {
    console.error('llmAssistParse failed', err);
    return null; // graceful degradation — caller falls back to the local "ask for calories" flow
  }
}

// Last-resort fallback: reached only when a food is genuinely not in the
// local database (or any typo/slang variant of something that is) — a
// restaurant item, a home-cooked dish, a branded product. Rather than
// refusing and asking the client for a manual calorie estimate, this asks
// Claude to estimate macros directly from its own nutrition knowledge, the
// same way a knowledgeable coach would ballpark an unfamiliar meal. Every
// entry logged this way is marked `estimated: true` with a capped
// confidence so it's visibly distinct from the coach's verified database —
// never silently presented as exact.
export type EstimatedFoodItem = { label: string; cal: number; protein_g: number; carbs_g: number; fat_g: number };

const ESTIMATE_SYSTEM_PROMPT = `You are a nutrition estimation assistant inside a food-logging app. The user's message describes food/drink that a local nutrition database did NOT recognize — it may be a restaurant or chain menu item, a home-cooked dish, a branded product, or something described in enough detail to estimate.

For each distinct food/drink item in the message:
- Identify a sensible label (include the brand/restaurant name if given).
- Infer a reasonable portion from context, or assume one typical serving if no amount is given.
- Estimate calories, protein (g), carbs (g), and fat (g) for that portion using your best available nutrition knowledge. Reasonable, honest estimates are expected — this is not a request for a precise lab measurement.

Respond with ONLY a JSON object, no other text, in this exact shape:
{"items": [{"label": "string", "cal": number, "protein_g": number, "carbs_g": number, "fat_g": number}]}

If nothing in the message is actually food or drink, respond with {"items": []}.`;

export async function llmEstimateFoods(text: string, apiKey: string): Promise<EstimatedFoodItem[] | null> {
  try {
    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 500,
      temperature: 0,
      system: ESTIMATE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: text }],
    });
    const block = msg.content[0];
    if (!block || block.type !== 'text') return null;
    const parsed = parseJsonLoose(block.text) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter(
      (it): it is EstimatedFoodItem =>
        !!it && typeof it === 'object' &&
        typeof (it as EstimatedFoodItem).label === 'string' &&
        typeof (it as EstimatedFoodItem).cal === 'number' &&
        typeof (it as EstimatedFoodItem).protein_g === 'number' &&
        typeof (it as EstimatedFoodItem).carbs_g === 'number' &&
        typeof (it as EstimatedFoodItem).fat_g === 'number'
    );
    return items.length > 0 ? items : null;
  } catch (err) {
    console.error('llmEstimateFoods failed', err);
    return null; // graceful degradation — caller falls back to the local "ask for calories" flow
  }
}

// Rates food quality (whole/minimally processed vs. junk/ultra-processed)
// AND estimates a full micronutrient panel — run once per message on every
// logged item, whether it matched the local database or was LLM-estimated,
// so both the rank's quality component and micronutrient totals always have
// a real signal, in a single call rather than two. There's no nutrition
// label to read here, just a name and portion, so the micronutrient numbers
// are honest estimates, not lab-measured values — that caveat is surfaced
// in the UI, not enforced here.
const MICRO_KEYS = [
  'fiber_g', 'sugar_g', 'sodium_mg', 'calcium_mg', 'iron_mg', 'potassium_mg', 'magnesium_mg', 'zinc_mg',
  'vitamin_a_mcg', 'vitamin_c_mg', 'vitamin_d_mcg', 'vitamin_e_mg', 'vitamin_k_mcg',
  'vitamin_b6_mg', 'vitamin_b12_mcg', 'folate_mcg',
] as const;
type MicroKey = (typeof MICRO_KEYS)[number];
export type FoodInsight = { quality_score: number } & Record<MicroKey, number>;

const INSIGHTS_SYSTEM_PROMPT = `You analyze food/drink log entries for a fitness coaching app. For each item, given its name and calorie count, provide:

1. quality_score (0-100 integer): nutritional quality based on the type of food, not portion size —
   85-100 whole/minimally processed (plain meat/fish/eggs, vegetables, fruit, whole grains, plain dairy)
   60-84 balanced/lightly processed (home-cooked mixed meals, whole-grain bread, nuts)
   35-59 moderately processed (fast food, fried food, sugary cereal, sweetened drinks)
   0-34 ultra-processed/junk (candy, chips, soda, pastries, alcohol)

2. A full micronutrient estimate for that specific portion, using your best nutrition knowledge (reasonable honest estimates, not a lab measurement): fiber_g, sugar_g, sodium_mg, calcium_mg, iron_mg, potassium_mg, magnesium_mg, zinc_mg, vitamin_a_mcg, vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, vitamin_b6_mg, vitamin_b12_mcg, folate_mcg. Use 0 for anything genuinely negligible in that food (e.g. vitamin_c_mg: 0 for plain chicken breast) — never omit a field.

Respond with ONLY a JSON object, no other text, in this exact shape:
{"items": [{"quality_score": number, "fiber_g": number, "sugar_g": number, "sodium_mg": number, "calcium_mg": number, "iron_mg": number, "potassium_mg": number, "magnesium_mg": number, "zinc_mg": number, "vitamin_a_mcg": number, "vitamin_c_mg": number, "vitamin_d_mcg": number, "vitamin_e_mg": number, "vitamin_k_mcg": number, "vitamin_b6_mg": number, "vitamin_b12_mcg": number, "folate_mcg": number}, ...]}
Each numbered line is ONE log entry, even if the line lists several foods or drinks: return exactly one object per numbered line, in the same order — for a line with several foods give the overall quality and the SUM of the micronutrients for the whole entry.`;

export { MICRO_KEYS };

/** Pasted/typed names can carry zero-width characters, line breaks and walls of text — tidy them before the AI sees them. */
export const tidyFoodName = (s: string): string => s.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'food';

/** The slice of the Anthropic client the rater needs (so tests can pass a fake). */
export type InsightsClient = { messages: { create: (args: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message> } };

type Asked = { status: 'ok'; items: Record<string, unknown>[] } | { status: 'unusable' } | { status: 'error' };

async function askInsights(client: InsightsClient, items: { name: string; calories: number }[]): Promise<Asked> {
  let text: string;
  try {
    const msg = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: Math.min(4000, 300 + items.length * 250),
      temperature: 0,
      system: INSIGHTS_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: items.map((it, i) => `${i + 1}. ${it.name} — ${Math.round(it.calories)} kcal`).join('\n') }],
    });
    const block = msg.content[0];
    if (!block || block.type !== 'text') return { status: 'unusable' };
    text = block.text;
  } catch (err) {
    console.error('llmEstimateFoodInsights request failed', err);
    return { status: 'error' }; // the AI service itself failed — retrying right now won't help
  }
  try {
    const parsed = parseJsonLoose(text) as { items?: unknown };
    if (!Array.isArray(parsed.items) || parsed.items.length === 0) return { status: 'unusable' };
    return { status: 'ok', items: parsed.items as Record<string, unknown>[] };
  } catch {
    return { status: 'unusable' };
  }
}

const clampMicro = (v: unknown) => Math.max(0, Number(v) || 0);

function toInsight(raw: Record<string, unknown>): FoodInsight {
  const insight = { quality_score: Math.max(0, Math.min(100, Math.round(Number(raw.quality_score) || 0))) } as FoodInsight;
  for (const key of MICRO_KEYS) insight[key] = clampMicro(raw[key]);
  return insight;
}

/** One entry that came back as several objects (a line listing several foods): average the quality, add up the micronutrients. */
function combine(raws: Record<string, unknown>[]): FoodInsight {
  const parts = raws.map(toInsight);
  if (parts.length === 1) return parts[0];
  const out = { quality_score: Math.round(parts.reduce((a, p) => a + p.quality_score, 0) / parts.length) } as FoodInsight;
  for (const key of MICRO_KEYS) out[key] = Math.round(parts.reduce((a, p) => a + p[key], 0) * 10) / 10;
  return out;
}

// Rates a batch of entries. If the AI answers with a different number of
// results than entries sent (it tends to split a long "milk, eggs, muesli…"
// line into several), the entries are rated one at a time instead — so one
// awkward entry can never leave the rest of its batch blank. An entry that
// still can't be rated comes back null (left blank, picked up again later).
export async function llmEstimateFoodInsights(items: { name: string; calories: number }[], apiKey: string, client?: InsightsClient): Promise<(FoodInsight | null)[] | null> {
  if (items.length === 0) return null;
  const anthropic: InsightsClient = client ?? new Anthropic({ apiKey });
  const named = items.map((it) => ({ name: tidyFoodName(it.name), calories: it.calories }));

  const first = await askInsights(anthropic, named);
  if (first.status === 'error') return null;
  if (first.status === 'ok') {
    if (first.items.length === named.length) return first.items.map(toInsight);
    if (named.length === 1) return [combine(first.items)];
  }
  if (named.length === 1) return null;

  const each = await Promise.all(named.map(async (n) => {
    const r = await askInsights(anthropic, [n]);
    return r.status === 'ok' ? combine(r.items) : null;
  }));
  return each.some(Boolean) ? each : null;
}

// Photo-based logging: a client photographs their plate instead of typing
// it out. One vision call identifies every distinct item AND estimates its
// full profile (macros + quality + micronutrients) in one pass, rather than
// chaining into the text-based estimator — a photo has no name to hand that
// function anyway, and this way it's a single request, not two.
export type PhotoFoodItem = { label: string; cal: number; protein_g: number; carbs_g: number; fat_g: number; quality_score: number } & Record<MicroKey, number>;

const PHOTO_SYSTEM_PROMPT = `You are a nutrition estimation assistant inside a food-logging app. You are shown a photo of a meal or food item. Identify every distinct food/drink item visible and, for each one:

1. A sensible label (e.g. "grilled chicken breast", "steamed rice", "side salad").
2. Estimate the portion size from what's visible in the photo (plate size, typical servings) and give calories, protein (g), carbs (g), fat (g) for that portion. Reasonable, honest visual estimates are expected — this is not a request for lab-precision.
3. quality_score (0-100 integer): nutritional quality based on the type of food —
   85-100 whole/minimally processed (plain meat/fish/eggs, vegetables, fruit, whole grains, plain dairy)
   60-84 balanced/lightly processed (home-cooked mixed meals, whole-grain bread, nuts)
   35-59 moderately processed (fast food, fried food, sugary cereal, sweetened drinks)
   0-34 ultra-processed/junk (candy, chips, soda, pastries, alcohol)
4. A full micronutrient estimate for that portion: fiber_g, sugar_g, sodium_mg, calcium_mg, iron_mg, potassium_mg, magnesium_mg, zinc_mg, vitamin_a_mcg, vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, vitamin_b6_mg, vitamin_b12_mcg, folate_mcg. Use 0 for anything negligible — never omit a field.

Respond with ONLY a JSON object, no other text, in this exact shape:
{"items": [{"label": "string", "cal": number, "protein_g": number, "carbs_g": number, "fat_g": number, "quality_score": number, "fiber_g": number, "sugar_g": number, "sodium_mg": number, "calcium_mg": number, "iron_mg": number, "potassium_mg": number, "magnesium_mg": number, "zinc_mg": number, "vitamin_a_mcg": number, "vitamin_c_mg": number, "vitamin_d_mcg": number, "vitamin_e_mg": number, "vitamin_k_mcg": number, "vitamin_b6_mg": number, "vitamin_b12_mcg": number, "folate_mcg": number}, ...]}

If the photo doesn't show any food or drink, respond with {"items": []}.`;

export async function llmAnalyzeMealPhoto(
  base64Data: string,
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
  apiKey: string
): Promise<PhotoFoodItem[] | null> {
  try {
    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 2000,
      temperature: 0,
      system: PHOTO_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64Data } },
          { type: 'text', text: 'What food/drink is in this photo?' },
        ],
      }],
    });
    const block = msg.content[0];
    if (!block || block.type !== 'text') return null;
    const parsed = parseJsonLoose(block.text) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return null;

    const clean = (v: unknown) => Math.max(0, Number(v) || 0);
    const items = parsed.items
      .filter((it): it is Record<string, unknown> => !!it && typeof it === 'object' && typeof (it as Record<string, unknown>).label === 'string')
      .map((r) => {
        const item = {
          label: String(r.label), cal: clean(r.cal), protein_g: clean(r.protein_g), carbs_g: clean(r.carbs_g), fat_g: clean(r.fat_g),
          quality_score: Math.max(0, Math.min(100, Math.round(Number(r.quality_score) || 0))),
        } as PhotoFoodItem;
        for (const key of MICRO_KEYS) item[key] = clean(r[key]);
        return item;
      });
    return items.length > 0 ? items : null;
  } catch (err) {
    console.error('llmAnalyzeMealPhoto failed', err);
    return null;
  }
}

const QUESTION_SYSTEM_PROMPT = `You are Vitto, the friendly AI nutrition assistant built into the Vitality coaching app. A client just asked you something the app's local logic can't pattern-match — a real question about nutrition, training, or how to use their numbers — instead of naming a food to log.

Answer it like a knowledgeable, encouraging coach's assistant would: direct, genuinely helpful, no filler, no "as an AI" disclaimers. Use the client's own targets/progress below when it makes the answer sharper or more personal, but don't force it in if it's not relevant. Keep it to 2-4 sentences — this is a chat bubble, not an article. Plain text only, emoji sparingly and only if it fits naturally.

If the question is asking for a medical diagnosis, treatment, or anything that needs a doctor or their coach's direct judgment (an injury, a medical condition, a prescription-level decision), say so briefly and suggest they bring it to their coach or a doctor — don't try to answer it yourself.`;

// Reached only when the local parser found no food, no small talk, and no
// app command to run — a genuine open question ("is peanut butter good for
// cutting?", "how much protein do I actually need?"). Without this, Vitto
// had no way to answer anything outside its own hardcoded patterns, which
// is exactly the gap that sends clients to ask a general chatbot instead.
export async function llmAnswerQuestion(
  text: string,
  ctxSummary: string,
  apiKey: string
): Promise<string | null> {
  try {
    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      temperature: 0.5,
      system: QUESTION_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `${ctxSummary}\n\nClient's message: "${text}"` }],
    });
    const block = msg.content[0];
    if (!block || block.type !== 'text') return null;
    const reply = block.text.trim();
    return reply.length > 0 ? reply : null;
  } catch (err) {
    console.error('llmAnswerQuestion failed', err);
    return null;
  }
}

// ── Structured food-message understanding (the "advanced foods" path) ────
//
// Reached when the local engine (foodParser.ts) isn't fully confident about
// part of a message: compound dishes, cafe/restaurant orders, brands,
// unfamiliar words. The model reads the message like a person would — sizes,
// counts, fractions, units, slang, Maltese food names — and returns one
// structured item per food. Items it maps onto a KNOWN FOODS entry are
// re-computed from the database numbers (grams -> macros) by llmItemToPart(),
// so trusted data stays trusted; only genuinely unknown foods use the
// model's own estimate (and are flagged as estimates).
import type { LLMFoodItem } from './foodParser';

const PARSE_SYSTEM_PROMPT = `You are the food-understanding engine inside a fitness coaching app used mainly in Malta/UK/US. Convert the client's message into the foods and drinks they say they ALREADY consumed.

Rules:
- One item per distinct food or drink. Understand sizes (mini/small/medium/large/xl), counts, fractions ("half a", "a couple of", "a dozen"), units (slice, bowl, cup, can, pint, tbsp, handful...), typos, slang, brands, cafe/restaurant orders and Maltese foods (pastizzi, ftira, hobz biz-zejt, kinnie, cisk...).
- "grams" = TOTAL grams (or ml for drinks) consumed for that item. If no amount was given, assume ONE typical serving and say so in "note". Use realistic portions (a slice of pizza ~107g, a medium banana ~118g, a tall latte ~350ml).
- "db": an EXACT name from the KNOWN FOODS list, but ONLY if the item genuinely IS that food (same food, not merely an ingredient of it). Otherwise null. Never invent names.
- Always give cal, protein_g, carbs_g, fat_g for the WHOLE portion in "grams" — honest best estimates, used when db is null.
- Compound dishes (e.g. "chicken shawarma wrap", "iced vanilla oat latte") are ONE item: db null unless a known dish is truly the same thing.
- "note": a short plain-English assumption ONLY when it matters ("assumed a 350ml cup"); otherwise null.
- "confidence": 0-1.
- Ignore words that aren't food. If nothing edible was consumed, return {"items": []}.

Respond with ONLY this JSON, no other text:
{"items":[{"label":"human readable name incl. size/amount","db":string|null,"grams":number,"cal":number,"protein_g":number,"carbs_g":number,"fat_g":number,"confidence":number,"note":string|null}]}`;

export async function llmParseFoodMessage(text: string, foodNames: string[], apiKey: string): Promise<LLMFoodItem[] | null> {
  try {
    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create(
      {
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1200,
        temperature: 0,
        system: PARSE_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: `KNOWN FOODS: ${foodNames.join(', ')}\n\nClient message: "${text.replace(/"/g, "'")}"` }],
      },
      { timeout: 9000 }
    );
    const block = msg.content[0];
    if (!block || block.type !== 'text') return null;
    const parsed = parseJsonLoose(block.text) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return null;
    const items: LLMFoodItem[] = [];
    for (const raw of parsed.items.slice(0, 12)) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      if (typeof r.label !== 'string' || !r.label.trim()) continue;
      items.push({
        label: r.label.trim().slice(0, 120),
        db: typeof r.db === 'string' && r.db.trim() ? r.db.trim() : null,
        grams: Number.isFinite(Number(r.grams)) ? Number(r.grams) : null,
        cal: Number(r.cal), protein_g: Number(r.protein_g), carbs_g: Number(r.carbs_g), fat_g: Number(r.fat_g),
        confidence: Number.isFinite(Number(r.confidence)) ? Number(r.confidence) : 0.8,
        note: typeof r.note === 'string' && r.note.trim() ? r.note.trim().slice(0, 140) : null,
      });
    }
    return items;
  } catch (err) {
    console.error('llmParseFoodMessage failed', err);
    return null; // graceful degradation — the local best-effort result stands
  }
}

// "Teach Vitto" by photo: read a product's nutrition table (and name) off a
// package. Used by the coach's Foods page for products Open Food Facts doesn't
// have — most Maltese brands. Never guesses: anything not clearly legible comes
// back null and the coach fills it in.
export type LabelReading = {
  name: string | null; brand: string | null; liquid: boolean;
  per100: { cal: number | null; prot: number | null; carb: number | null; fat: number | null };
  servingG: number | null; packG: number | null; note: string | null;
};

const LABEL_SYSTEM_PROMPT = `You read food packaging for a nutrition app. The photo shows a product's package — the front, the nutrition table, or both.

Extract:
- name: the product name as a person would say it (e.g. "Twistees cheese", "Kinnie"), or null if not visible.
- brand: the brand, or null.
- liquid: true if it's a drink sold by volume (values are per 100ml), else false.
- per100: energy in kcal, protein, carbohydrate and fat, all PER 100g (or per 100ml). If the table only gives per-serving values, convert them to per 100 using the stated serving size. Energy: use the kcal figure (not kJ).
- servingG: the stated serving/portion size in g or ml, or null.
- packG: the total pack size in g or ml, or null.
- note: one short sentence if something was hard to read or you had to convert, else null.

Rules: copy numbers exactly as printed. If a number is not clearly legible, use null — NEVER estimate or guess a value. Respond with ONLY a JSON object:
{"name": string|null, "brand": string|null, "liquid": boolean, "per100": {"cal": number|null, "prot": number|null, "carb": number|null, "fat": number|null}, "servingG": number|null, "packG": number|null, "note": string|null}
If the photo isn't a food or drink package, respond with {"name": null, "brand": null, "liquid": false, "per100": {"cal": null, "prot": null, "carb": null, "fat": null}, "servingG": null, "packG": null, "note": "That doesn't look like a food package."}`;

export async function llmReadNutritionLabel(
  base64Data: string,
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
  apiKey: string,
): Promise<LabelReading | null> {
  try {
    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      temperature: 0,
      system: LABEL_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64Data } },
          { type: 'text', text: 'Read this package.' },
        ],
      }],
    });
    const block = msg.content[0];
    if (!block || block.type !== 'text') return null;
    const r = parseJsonLoose(block.text) as Record<string, unknown>;
    const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);
    const p = (r.per100 && typeof r.per100 === 'object' ? r.per100 : {}) as Record<string, unknown>;
    return {
      name: str(r.name), brand: str(r.brand), liquid: r.liquid === true,
      per100: { cal: n(p.cal), prot: n(p.prot), carb: n(p.carb), fat: n(p.fat) },
      servingG: n(r.servingG), packG: n(r.packG), note: str(r.note),
    };
  } catch (err) {
    console.error('llmReadNutritionLabel failed', err);
    return null;
  }
}
