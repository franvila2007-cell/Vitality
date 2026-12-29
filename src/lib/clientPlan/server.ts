// The private plan link: making it, turning it off, opening it and saving what
// the client does. Every read and write goes through openPlan(), which checks
// the link and that the plan is approved. Server-only.
import { randomBytes } from 'node:crypto';
import type { createAdminClient } from '@/lib/supabase/admin';
import { isCooking, isCookTime, type Cooking, type CookTime } from '@/lib/mealPlan/cooking';
import { hasClientPage } from '@/lib/mealPlan/brands';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import { PlanSaveError } from './errors';
import { countMeals, isEnergy, isHunger, looksWrong, parseKg, planKg, toCheckIn, tooLow, type Energy, type Hunger } from './progress';
import { islandOf } from '@/lib/shops/towns';
import { EURO, isLevel, levelOfEuro, type Level } from './budget';
import { isOtherSize, isSized, NOTE_MAX, roughKcal, type OtherSize } from './charge';
import { EATING_OUT, plannedKcal, RATINGS, TRAINING_TIMES, type ClientPlan, type Rating, type TrainingTime } from './plan';
import { kitchenRuns, startKitchen } from './kitchenRuns';
import { EXTRA, hadOf, plannedMeal, READ_MAX, toHad, toItems, type HadItem, type PastDay } from './log';
import { readMeal, type ReadMeal } from './readMeal';
import { PAID_MAX, RECEIPT } from './spend';
import { isKind, toDetails, toLifts, toRoutines, toSession, TRAIN_BACK, type Details, type Kind, type Lift, type Routine, type Session } from './training';
import { foodBands, pricesFor } from './shops';
import { buildClientPlan, recipeKeys, runsLeft, type SavedKitchen, type SavedMeal, type SavedRatings } from './view';
import { isDay, maltaToday, mondayOf, plusDays } from './week';

type Admin = ReturnType<typeof createAdminClient>;


export { PlanSaveError };

const newToken = () => randomBytes(32).toString('base64url');
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const planPath = (token: string) => `/plan/${token}`;

// ── the coach's side ────────────────────────────────────────────────────────
export async function activeLinkPath(admin: Admin, requestId: string): Promise<string | null> {
  const { data } = await admin.from('meal_plan_links').select('token, enabled').eq('request_id', requestId).maybeSingle();
  return data?.enabled ? planPath(data.token) : null;
}

/** Makes the client's link, or a new address if the old one was turned off. A working link is left as it is. */
export async function turnLinkOn(admin: Admin, requestId: string): Promise<void> {
  const { data: link, error } = await admin.from('meal_plan_links').select('id, enabled').eq('request_id', requestId).maybeSingle();
  if (error) throw error;
  if (link?.enabled) return;
  const { error: saveError } = link
    ? await admin.from('meal_plan_links').update({ token: newToken(), enabled: true, updated_at: new Date().toISOString() }).eq('id', link.id)
    : await admin.from('meal_plan_links').upsert({ request_id: requestId, token: newToken() }, { onConflict: 'request_id', ignoreDuplicates: true });
  if (saveError) throw saveError;
}

export async function turnLinkOff(admin: Admin, requestId: string): Promise<void> {
  const { error } = await admin.from('meal_plan_links').update({ enabled: false, updated_at: new Date().toISOString() }).eq('request_id', requestId);
  if (error) throw error;
}

export type OffPlanMeal = { day: string; slot: string; size: OtherSize; note: string | null; kcal: number };
export type OffPlanWeek = { requestId: string; meals: OffPlanMeal[]; /** eaten as planned in the same days */ planned: number };

/** The last seven days of "I had something else", for the coach to read. Clients with the most come first; nobody is messaged. */
export async function offPlanWeek(admin: Admin, requestIds: string[], now = new Date()): Promise<OffPlanWeek[]> {
  if (!requestIds.length) return [];
  const today = maltaToday(now);
  const { data: links, error } = await admin.from('meal_plan_links').select('id, request_id').in('request_id', requestIds);
  if (error) throw error;
  if (!links.length) return [];
  const { data: rows, error: rowsError } = await admin.from('meal_plan_client_meals').select('link_id, day, slot, eaten, other, other_note, other_kcal, had')
    .in('link_id', links.map((l) => l.id)).gte('day', plusDays(today, -6)).lte('day', today);
  if (rowsError) throw rowsError;
  const slotOrder = ['breakfast', 'lunch', 'dinner'];
  return links.map((l) => {
    const mine = rows.filter((r) => r.link_id === l.id);
    return {
      requestId: l.request_id,
      planned: mine.filter((r) => r.eaten).length,
      meals: mine.flatMap((r): OffPlanMeal[] => (isOtherSize(r.other) ? [{ day: r.day, slot: r.slot, size: r.other, note: toHad(r.had)?.name ?? r.other_note, kcal: r.other_kcal ?? 0 }] : []))
        .sort((a, b) => b.day.localeCompare(a.day) || slotOrder.indexOf(b.slot) - slotOrder.indexOf(a.slot)),
    };
  }).filter((w) => w.meals.length).sort((a, b) => b.meals.length - a.meals.length);
}

export type Activity = { requestId: string; /** training in the last seven days */ sessions: Session[]; /** days with anything logged, and what they came to on average */ days: number; kcal: number | null };

/** Training and tracked calories of the last seven days, for the coach to read. */
export async function activityWeek(admin: Admin, requestIds: string[], now = new Date()): Promise<Activity[]> {
  if (!requestIds.length) return [];
  const today = maltaToday(now);
  const from = plusDays(today, -6);
  const { data: links, error } = await admin.from('meal_plan_links').select('id, request_id').in('request_id', requestIds);
  if (error) throw error;
  if (!links.length) return [];
  const ids = links.map((l) => l.id);
  const [training, meals] = await Promise.all([
    admin.from('meal_plan_training').select('link_id, day, kind, minutes, lifts, details').in('link_id', ids).gte('day', from).order('day'),
    // Today isn't over yet, so it would pull the average down.
    admin.from('meal_plan_client_meals').select('link_id, day, slot, eaten, other, other_kcal, had').in('link_id', ids).gte('day', from).lte('day', plusDays(today, -1)),
  ]);
  if (training.error) throw training.error;
  if (meals.error) throw meals.error;
  return links.map((l) => {
    const byDay = new Map<string, number>();
    for (const r of meals.data) if (r.link_id === l.id && (r.eaten || r.other || r.had)) byDay.set(r.day, (byDay.get(r.day) ?? 0) + (toHad(r.had)?.kcal ?? r.other_kcal ?? 0));
    const kcals = [...byDay.values()].filter((k) => k > 0);
    return { requestId: l.request_id, days: byDay.size, kcal: kcals.length ? Math.round(kcals.reduce((a, b) => a + b, 0) / kcals.length / 10) * 10 : null, sessions: training.data.filter((t) => t.link_id === l.id).flatMap((t) => toSession(t) ?? []) };
  }).filter((a) => a.sessions.length || a.days).sort((a, b) => b.sessions.length - a.sessions.length);
}

/** Days before this week, from what was saved. */
function historyOf(rows: { day: string; slot: string; eaten: boolean; other: string | null; other_note: string | null; other_kcal: number | null; had: unknown }[], monday: string, plan: ClientPlan): PastDay[] {
  const days = new Map<string, PastDay>();
  const order = [...plan.slots.map((s) => s.slot as string), EXTRA];
  for (const r of rows) {
    if (r.day >= monday || !(r.eaten || r.other || r.had)) continue;
    const had = toHad(r.had);
    // Logged before we kept the dish: what was set aside for that meal.
    const meal = had ? { name: had.name, kcal: had.kcal, protein: had.protein }
      : r.eaten ? { name: 'From your plan', kcal: plan.slots.find((s) => s.slot === r.slot)?.kcal ?? 0, protein: null }
        : { name: r.other === 'skipped' ? 'Skipped' : r.other_note || 'Something else', kcal: r.other_kcal ?? 0, protein: null };
    const day = days.get(r.day) ?? { day: r.day, meals: [] };
    day.meals.push({ slot: r.slot, ...meal });
    days.set(r.day, day);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ ...d, meals: d.meals.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot)) }));
}

/** How many days back Progress goes, and how often the AI may help read a meal in a day. */
const HISTORY_DAYS = 35;
const SPEND_WEEKS = 10;
const MAX_RATINGS = 200;
const MAX_WATER = 30;
export const READS_A_DAY = 25;

// ── the client's side ───────────────────────────────────────────────────────
export type OpenPlan = { linkId: string; planId: string; firstOpenedAt: string | null; plan: ClientPlan; /** for checking what they type; never sent to the page */ body: { heightCm: number; kg: number } };

/** The plan behind a link, or null when the link is wrong or off, the plan isn't one of Vitality's own, or no version of it is approved. */
export async function openPlan(admin: Admin, token: string, now = new Date()): Promise<OpenPlan | null> {
  if (!TOKEN_RE.test(token)) return null;
  const { data: link, error } = await admin.from('meal_plan_links').select('id, request_id, enabled, training, first_opened_at, kitchen, shop_id, town, budget, budget_euro, cooking, brands, cook_time, goal_kg, routines, ratings').eq('token', token).maybeSingle();
  if (error) throw error;
  if (!link?.enabled) return null;

  const today = maltaToday(now);
  const monday = mondayOf(today);
  const ratings = (link.ratings ?? {}) as SavedRatings;
  const [request, approved, saved, runs, bought, bands, logged, checkins, past, training] = await Promise.all([
    admin.from('meal_plan_requests').select('source').eq('id', link.request_id).single(),
    // A plan edited after its tick can fail its checks again: then it waits for the coach, like an unapproved one.
    admin.from('meal_plans').select('id, state').eq('request_id', link.request_id).not('approved_at', 'is', null).in('status', ['ready', 'generated'])
      .order('version', { ascending: false }).limit(1).maybeSingle(),
    admin.from('meal_plan_client_meals').select('day, slot, choice, choice_plan_id, eaten, other, other_note, other_kcal, had, out_order, water').eq('link_id', link.id).gte('day', monday).lte('day', plusDays(monday, 13)),
    kitchenRuns(admin, link.id, Object.values(ratings).flatMap((r) => (r.v === 'love' && r.run ? [r.run] : []))),
    admin.from('meal_plan_shopping').select('week, ingredient_id, bought, paid_cents').eq('link_id', link.id).gte('week', plusDays(monday, -SPEND_WEEKS * 7)).lte('week', plusDays(monday, 7)),
    foodBands(admin),
    admin.from('meal_plan_client_meals').select('day, slot, eaten, other').eq('link_id', link.id).lte('day', today),
    admin.from('meal_plan_progress').select('day, weight_kg, hunger, energy').eq('link_id', link.id).order('day'),
    admin.from('meal_plan_client_meals').select('day, slot, eaten, other, other_note, other_kcal, had').eq('link_id', link.id).gte('day', plusDays(monday, -HISTORY_DAYS)).lt('day', monday),
    admin.from('meal_plan_training').select('day, kind, minutes, lifts, details').eq('link_id', link.id).gte('day', plusDays(today, -180)).order('day'),
  ]);
  for (const r of [request, approved, saved, bought, logged, checkins, past, training]) if (r.error) throw r.error;
  if (!hasClientPage(request.data!.source)) return null;
  const state = approved.data?.state as PlanState | undefined;
  if (!approved.data || !state?.recipes?.length || !state.targets || !state.intake) return null;

  const planId = approved.data.id;
  const plan = buildClientPlan({
    planId, state, saved: (saved.data ?? []) as SavedMeal[], training: link.training, today,
    // A rebuilt plan has its own targets and food rules: recipes made on the old one stop showing.
    kitchen: link.kitchen as SavedKitchen | null, runs: runs.filter((r) => r.plan_id === planId), now: now.getTime(), area: link, cooking: link.cooking, time: link.cook_time, bands, ratings,
  });
  // Every run on this link counts towards the limit, also those from before a rebuild.
  plan.kitchen.left = runsLeft(runs, now.getTime());
  plan.shops = await pricesFor(admin, [...new Set(plan.recipes.flatMap((r) => r.ingredients.map((i) => i.id)))], today, link.brands);
  plan.shopId = plan.shops.find((s) => s.id === link.shop_id)?.id ?? plan.shops[0]?.id ?? null;
  plan.bought = (bought.data ?? []).filter((b) => b.bought && b.week >= monday && b.ingredient_id !== RECEIPT).map((b) => `${b.week}|${b.ingredient_id}`);
  plan.paid = Object.fromEntries((bought.data ?? []).flatMap((b) => (b.paid_cents ? [[`${b.week}|${b.ingredient_id}`, b.paid_cents]] : [])));
  // Weight stays off the page for anyone the plan's own rules hold back from losing it.
  const weight = !state.targets.flags.some((f) => f.code === 'underweight' || f.code === 'under_18');
  plan.progress = {
    checkins: (checkins.data ?? []).map(toCheckIn).map((c) => (weight ? c : { ...c, kg: null })),
    goalKg: weight && link.goal_kg !== null ? Number(link.goal_kg) : null, weight,
    ...countMeals((logged.data ?? []).filter((r) => r.slot !== EXTRA).map((r) => ({ day: r.day, eaten: r.eaten, other: isOtherSize(r.other) ? { size: r.other, note: null, kcal: 0 } : null })), plan.slots.length),
    portions: state.adjusted?.at(-1)?.day ?? null,
  };
  plan.sessions = (training.data ?? []).flatMap((t) => toSession(t) ?? []);
  plan.routines = toRoutines(link.routines) ?? [];
  plan.history = historyOf(past.data ?? [], monday, plan);
  plan.usuals = [...(past.data ?? [])].sort((a, b) => b.day.localeCompare(a.day)).flatMap((r) => toHad(r.had)?.items ?? []).slice(0, 30);
  return { linkId: link.id, planId, firstOpenedAt: link.first_opened_at, plan, body: { heightCm: state.intake.targets.heightCm, kg: planKg(state) } };
}

export type PlanAction =
  | { action: 'open' }
  | { action: 'swap'; day: string; slot: string; choice: string }
  | { action: 'eat'; day: string; slot: string; eaten: boolean }
  /** What they had instead, or their snacks and drinks (slot 'extra', the whole day's list) */
  | { action: 'had'; day: string; slot: string; items: HadItem[] }
  /** Works out what they typed; saves nothing */
  | { action: 'read_meal'; text: string }
  /** What they'll order when eating out */
  | { action: 'order'; day: string; slot: string; order: string | null }
  | ({ action: 'trained'; day: string; kind: Kind; minutes: number | null; lifts: Lift[] } & Details)
  | { action: 'untrained'; day: string; kind: Kind }
  /** Their own saved workouts, the whole list */
  | { action: 'routines'; routines: Routine[] }
  /** What they thought of a dish; null takes it back */
  | { action: 'rate'; recipe: string; rating: Rating | null }
  | { action: 'water'; day: string; glasses: number }
  /** What they paid for a food, or for the whole shop ('receipt') */
  | { action: 'paid'; week: string; ingredient: string; cents: number | null }
  /** Just today's weight */
  | { action: 'weigh'; kg: number | string }
  /** Had something else, or skipped it; size null undoes it */
  | { action: 'other'; day: string; slot: string; size: OtherSize | null; note?: string }
  | { action: 'training'; training: TrainingTime }
  /** What they always have, and what they love, as food keys */
  | { action: 'kitchen'; have: string[]; love: string[] }
  /** Four new options for one meal, for a few meals, or for 'every' meal */
  | { action: 'cook_from_kitchen'; slot: string | string[] }
  /** How long they have to cook */
  | { action: 'time'; time: CookTime }
  /** Today's check-in: any part may be left out */
  | { action: 'checkin'; kg: number | string | null; hunger: Hunger | null; energy: Energy | null }
  | { action: 'goal'; kg: number | string | null }
  /** How much they like to cook */
  | { action: 'cooking'; level: Cooking }
  /** The brand of a food to buy in a shop; null goes back to the cheapest */
  | { action: 'brand'; shop: string; ingredient: string; name: string | null }
  /** Their town, and a budget: a level, or an amount in euro a week */
  | { action: 'area'; town: string; budget: Level; euro: number | null }
  | { action: 'shop'; shop: string }
  | { action: 'bought'; week: string; ingredient: string; bought: boolean };

/** Saves one thing the client did. Swaps can only use a recipe for that meal from this client's own approved plan. */
export async function savePlanAction(admin: Admin, open: OpenPlan, body: unknown): Promise<{ kitchenRuns: string[] } | { read: ReadMeal } | void> {
  const b = (body ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  const { plan, linkId } = open;

  if (b.action === 'open') {
    const { error } = await admin.from('meal_plan_links').update({ last_opened_at: now, ...(open.firstOpenedAt ? {} : { first_opened_at: now }) }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'training') {
    if (!(TRAINING_TIMES as readonly unknown[]).includes(b.training)) throw new PlanSaveError('Pick one of the training times.');
    const { error } = await admin.from('meal_plan_links').update({ training: b.training as TrainingTime, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'kitchen') {
    const keys = new Set(plan.kitchen.foods.map((f) => f.key));
    const list = (v: unknown) => { if (!Array.isArray(v) || !v.every((k) => keys.has(k))) throw new PlanSaveError('That food is not on your list.'); return [...new Set(v as string[])]; };
    const have = list(b.have);
    const love = list(b.love).filter((k) => have.includes(k));
    const { error } = await admin.from('meal_plan_links').update({ kitchen: { have, love, updated: plan.today }, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'cook_from_kitchen') {
    const slots = plan.slots.map((s) => s.slot).filter((s) => b.slot === 'every' || s === b.slot || (Array.isArray(b.slot) && b.slot.includes(s)));
    if (!slots.length) throw new PlanSaveError('That meal is not in this plan.');
    return { kitchenRuns: await startKitchen(admin, open, slots) };
  }
  if (b.action === 'time') {
    if (!isCookTime(b.time)) throw new PlanSaveError('Pick one of the cooking times.');
    const { error } = await admin.from('meal_plan_links').update({ cook_time: b.time, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  // Yesterday is allowed so a page left open past midnight still saves to the day it shows.
  const dayOk = (last: string, back = 1) => { if (!isDay(b.day) || b.day < plusDays(plan.today, -back) || b.day > last) throw new PlanSaveError('That day can’t be changed.'); return b.day; };
  if (b.action === 'read_meal') {
    const text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : '';
    if (text.length < 2 || text.length > READ_MAX) throw new PlanSaveError('Tell us what it was in a few words.');
    const mayAsk = async () => {
      const { data, error } = await admin.from('meal_plan_links').select('reads').eq('id', linkId).single();
      if (error) throw error;
      const reads = (data.reads ?? {}) as { day?: string; n?: number };
      const n = reads.day === plan.today ? (reads.n ?? 0) : 0;
      if (n >= READS_A_DAY) return false;
      const { error: saveError } = await admin.from('meal_plan_links').update({ reads: { day: plan.today, n: n + 1 } }).eq('id', linkId);
      if (saveError) throw saveError;
      return true;
    };
    return { read: await readMeal(admin, text, { mayAsk }) };
  }
  if (b.action === 'routines') {
    const routines = toRoutines(b.routines);
    if (!routines) throw new PlanSaveError('Give each workout its own name and at least one exercise.');
    const { error } = await admin.from('meal_plan_links').update({ routines, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'rate') {
    const recipe = plan.recipes.find((r) => r.key === b.recipe);
    if (!recipe || (b.rating !== null && !RATINGS.includes(b.rating as Rating))) throw new PlanSaveError('That recipe is not in this plan.');
    const { data, error } = await admin.from('meal_plan_links').select('ratings').eq('id', linkId).single();
    if (error) throw error;
    const { [recipe.name]: old, ...rest } = (data.ratings ?? {}) as SavedRatings;
    // One of their kitchen dishes: remember which run holds it, so it can stay past its four weeks.
    const run = old?.run ?? (recipe.kitchen && b.rating === 'love' ? (await kitchenRuns(admin, linkId)).find((r) => recipeKeys((r.recipes ?? []) as never).includes(recipe.key))?.id : undefined);
    const kept = Object.entries(rest).sort(([, x], [, y]) => y.day.localeCompare(x.day)).slice(0, MAX_RATINGS - 1);
    const ratings: SavedRatings = { ...Object.fromEntries(kept), ...(b.rating === null ? {} : { [recipe.name]: { v: b.rating as Rating, day: plan.today, ...(run ? { run } : {}) } }) };
    const { error: saveError } = await admin.from('meal_plan_links').update({ ratings, updated_at: now }).eq('id', linkId);
    if (saveError) throw saveError;
    return;
  }
  if (b.action === 'water') {
    const day = dayOk(plan.today);
    if (!Number.isInteger(b.glasses) || (b.glasses as number) < 0 || (b.glasses as number) > MAX_WATER) throw new PlanSaveError('Check the number of glasses.');
    const { error } = await admin.from('meal_plan_client_meals').upsert({ link_id: linkId, day, slot: EXTRA, water: b.glasses as number, updated_at: now }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (b.action === 'paid') {
    const monday = mondayOf(plan.today);
    const cents = b.cents ?? null;
    const known = b.ingredient === RECEIPT || (typeof b.ingredient === 'string' && INGREDIENT_BY_ID.has(b.ingredient));
    if (!known || ![monday, plusDays(monday, 7)].includes(b.week as string) || (cents !== null && !(Number.isInteger(cents) && (cents as number) >= 1 && (cents as number) <= PAID_MAX))) throw new PlanSaveError('Type an amount like 3.50.');
    const row = { link_id: linkId, week: b.week as string, ingredient_id: b.ingredient as string };
    // They paid for it, so it's in the basket. Taking the price away leaves the tick as it is.
    const { error } = cents === null
      ? await admin.from('meal_plan_shopping').update({ paid_cents: null }).eq('link_id', linkId).eq('week', row.week).eq('ingredient_id', row.ingredient_id)
      : await admin.from('meal_plan_shopping').upsert({ ...row, paid_cents: cents as number, bought: true }, { onConflict: 'link_id,week,ingredient_id' });
    if (error) throw error;
    return;
  }
  if (b.action === 'trained' || b.action === 'untrained') {
    const day = dayOk(plan.today, TRAIN_BACK);
    if (!isKind(b.kind)) throw new PlanSaveError('Pick what you did.');
    if (b.action === 'untrained') {
      const { error } = await admin.from('meal_plan_training').delete().eq('link_id', linkId).eq('day', day).eq('kind', b.kind);
      if (error) throw error;
      return;
    }
    const minutes = b.minutes ?? null;
    const lifts = b.kind === 'weights' ? toLifts(b.lifts) : [];
    if (minutes !== null && !(Number.isInteger(minutes) && (minutes as number) >= 1 && (minutes as number) <= 600)) throw new PlanSaveError('Check the minutes.');
    if (!lifts) throw new PlanSaveError('Check the numbers of your exercises.');
    const details = toDetails(b);
    if (!details) throw new PlanSaveError('Check the distance.');
    const { error } = await admin.from('meal_plan_training').upsert({ link_id: linkId, day, kind: b.kind, minutes: minutes as number | null, lifts, details, updated_at: now }, { onConflict: 'link_id,day,kind' });
    if (error) throw error;
    return;
  }
  if (b.action === 'checkin' || b.action === 'goal' || b.action === 'weigh') {
    const typed = b.kg ?? null;
    if (typed !== null && !plan.progress.weight) throw new PlanSaveError('Your coach will look at this with you.');
    const kg = parseKg(typed);
    if (typed !== null && kg === null) throw new PlanSaveError('Type your weight in kg, like 72.5.');
    if (b.action === 'goal') {
      if (kg !== null && tooLow(kg, open.body.heightCm)) throw new PlanSaveError('Let’s pick that goal together. Message your coach.');
      const { error } = await admin.from('meal_plan_links').update({ goal_kg: kg, updated_at: now }).eq('id', linkId);
      if (error) throw error;
      return;
    }
    const before = plan.progress.checkins.find((c) => c.day === plan.today);
    // Only a weight: what they said about the week stays.
    const [hunger, energy] = b.action === 'weigh' ? [before?.hunger ?? null, before?.energy ?? null] : [b.hunger ?? null, b.energy ?? null];
    if (b.action === 'weigh' && kg === null) throw new PlanSaveError('Type your weight in kg, like 72.5.');
    if ((hunger !== null && !isHunger(hunger)) || (energy !== null && !isEnergy(energy))) throw new PlanSaveError('Pick one of the answers.');
    if (kg === null && !hunger && !energy) throw new PlanSaveError('Fill in at least one part.');
    const last = plan.progress.checkins.findLast((c) => c.kg !== null && c.day !== plan.today)?.kg ?? open.body.kg;
    if (kg !== null && looksWrong(kg, last)) throw new PlanSaveError('That’s very different from before. Check the number, or message your coach.');
    const { error } = await admin.from('meal_plan_progress').upsert({ link_id: linkId, day: plan.today, weight_kg: kg ?? before?.kg ?? null, hunger, energy, updated_at: now }, { onConflict: 'link_id,day' });
    if (error) throw error;
    return;
  }
  if (b.action === 'cooking') {
    if (!isCooking(b.level)) throw new PlanSaveError('Pick one of the cooking levels.');
    const { error } = await admin.from('meal_plan_links').update({ cooking: b.level, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'brand') {
    const shop = plan.shops.find((s) => s.id === b.shop);
    if (!shop?.prices.some((p) => p.id === b.ingredient && (b.name === null || p.name === b.name))) throw new PlanSaveError('We don’t have a price for that.');
    const { data, error } = await admin.from('meal_plan_links').select('brands').eq('id', linkId).single();
    if (error) throw error;
    const brands = (data.brands ?? {}) as Record<string, Record<string, string>>;
    const mine = { ...brands[shop.id] };
    if (b.name === null) delete mine[b.ingredient as string]; else mine[b.ingredient as string] = b.name as string;
    const { error: saveError } = await admin.from('meal_plan_links').update({ brands: { ...brands, [shop.id]: mine }, updated_at: now }).eq('id', linkId);
    if (saveError) throw saveError;
    return;
  }
  if (b.action === 'area') {
    if (typeof b.town !== 'string' || !islandOf(b.town)) throw new PlanSaveError('Pick your town from the list.');
    const euro = b.euro ?? null;
    if (euro !== null && !(Number.isInteger(euro) && (euro as number) >= EURO.min && (euro as number) <= EURO.max)) throw new PlanSaveError(`Type an amount from €${EURO.min} to €${EURO.max} a week.`);
    if (euro === null && !isLevel(b.budget)) throw new PlanSaveError('Pick a budget.');
    const { error } = await admin.from('meal_plan_links').update({ town: b.town, budget: euro === null ? (b.budget as Level) : levelOfEuro(euro as number), budget_euro: euro as number | null, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'shop') {
    if (!plan.shops.some((s) => s.id === b.shop)) throw new PlanSaveError('We don’t have prices for that shop.');
    const { error } = await admin.from('meal_plan_links').update({ shop_id: b.shop as string, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'bought') {
    const monday = mondayOf(plan.today);
    if (typeof b.bought !== 'boolean' || typeof b.ingredient !== 'string' || !INGREDIENT_BY_ID.has(b.ingredient) || ![monday, plusDays(monday, 7)].includes(b.week as string)) throw new PlanSaveError('That can’t be ticked.');
    const { error } = await admin.from('meal_plan_shopping').upsert({ link_id: linkId, week: b.week as string, ingredient_id: b.ingredient, bought: b.bought }, { onConflict: 'link_id,week,ingredient_id' });
    if (error) throw error;
    return;
  }
  if (b.action === 'had' && b.slot === EXTRA) {
    const day = dayOk(plan.today);
    const items = toItems(b.items);
    if (!items) throw new PlanSaveError('Check the calories you typed.');
    const { error } = await admin.from('meal_plan_client_meals').upsert({ link_id: linkId, day, slot: EXTRA, had: items.length ? hadOf(items) : null, updated_at: now }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (!['swap', 'eat', 'other', 'had', 'order'].includes(b.action as string)) throw new PlanSaveError('Unknown action.');

  const slot = plan.slots.find((s) => s.slot === b.slot)?.slot;
  if (!slot) throw new PlanSaveError('That meal is not in this plan.');
  const day = dayOk(b.action === 'swap' || b.action === 'order' ? plusDays(mondayOf(plan.today), 13) : plan.today);

  const row = { link_id: linkId, day, slot, updated_at: now };
  // On a Monday, yesterday is in last week, which the page no longer holds: go by what's set aside for that meal.
  const meal = plan.days.find((d) => d.date === day)?.meals.find((m) => m.slot === slot);
  const setAside = plan.slots.find((s) => s.slot === slot)!.kcal;
  if (b.action === 'eat') {
    if (typeof b.eaten !== 'boolean') throw new PlanSaveError('Unknown action.');
    const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, eaten: b.eaten, other: null, other_note: null, other_kcal: null, had: !b.eaten ? null : meal ? plannedMeal(plan, meal) : { name: 'From your plan', kcal: setAside, protein: null, carbs: null, fat: null } }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (b.action === 'had') {
    const items = toItems(b.items);
    if (!items?.length) throw new PlanSaveError('Add what you had first.');
    const had = hadOf(items);
    // Out for a meal, as planned: that is the planned meal, whatever was on the plate.
    const asPlanned = meal?.choice === EATING_OUT;
    const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, eaten: asPlanned, other: asPlanned ? null : 'tracked', other_note: null, other_kcal: asPlanned ? null : had.kcal, had }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (b.action === 'order') {
    if (b.order !== null && !plan.out.some((p) => p.orders.some((o) => o.key === b.order))) throw new PlanSaveError('That order is not in this plan.');
    const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, choice: EATING_OUT, choice_plan_id: open.planId, out_order: b.order as string | null }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (b.action === 'other') {
    if (b.size !== null && !isSized(b.size)) throw new PlanSaveError('Unknown action.');
    if (b.note !== undefined && typeof b.note !== 'string') throw new PlanSaveError('Unknown action.');
    const note = (b.note ?? '').replace(/\s+/g, ' ').trim();
    if (note.length > NOTE_MAX) throw new PlanSaveError('That note is too long.');
    const planned = meal ? plannedKcal(plan, meal) : setAside;
    const { error } = await admin.from('meal_plan_client_meals').upsert(
      { ...row, eaten: false, other: b.size, other_note: b.size ? note || null : null, other_kcal: b.size ? roughKcal(planned, b.size) : null, had: null },
      { onConflict: 'link_id,day,slot' },
    );
    if (error) throw error;
    return;
  }
  if (b.choice !== EATING_OUT && !plan.recipes.some((r) => r.key === b.choice && r.slot === slot)) throw new PlanSaveError('That recipe is not in this plan.');
  const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, choice: b.choice as string, choice_plan_id: open.planId, out_order: null }, { onConflict: 'link_id,day,slot' });
  if (error) throw error;
}
