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
import { isOtherSize, NOTE_MAX, roughKcal, type OtherSize } from './charge';
import { EATING_OUT, plannedKcal, TRAINING_TIMES, type ClientPlan, type TrainingTime } from './plan';
import { kitchenRuns, startKitchen } from './kitchenRuns';
import { foodBands, pricesFor } from './shops';
import { buildClientPlan, runsLeft, type SavedKitchen, type SavedMeal } from './view';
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
  const { data: rows, error: rowsError } = await admin.from('meal_plan_client_meals').select('link_id, day, slot, eaten, other, other_note, other_kcal')
    .in('link_id', links.map((l) => l.id)).gte('day', plusDays(today, -6)).lte('day', today);
  if (rowsError) throw rowsError;
  const slotOrder = ['breakfast', 'lunch', 'dinner'];
  return links.map((l) => {
    const mine = rows.filter((r) => r.link_id === l.id);
    return {
      requestId: l.request_id,
      planned: mine.filter((r) => r.eaten).length,
      meals: mine.flatMap((r): OffPlanMeal[] => (isOtherSize(r.other) ? [{ day: r.day, slot: r.slot, size: r.other, note: r.other_note, kcal: r.other_kcal ?? 0 }] : []))
        .sort((a, b) => b.day.localeCompare(a.day) || slotOrder.indexOf(b.slot) - slotOrder.indexOf(a.slot)),
    };
  }).filter((w) => w.meals.length).sort((a, b) => b.meals.length - a.meals.length);
}

// ── the client's side ───────────────────────────────────────────────────────
export type OpenPlan = { linkId: string; planId: string; firstOpenedAt: string | null; plan: ClientPlan; /** for checking what they type; never sent to the page */ body: { heightCm: number; kg: number } };

/** The plan behind a link, or null when the link is wrong or off, the plan isn't one of Vitality's own, or no version of it is approved. */
export async function openPlan(admin: Admin, token: string, now = new Date()): Promise<OpenPlan | null> {
  if (!TOKEN_RE.test(token)) return null;
  const { data: link, error } = await admin.from('meal_plan_links').select('id, request_id, enabled, training, first_opened_at, kitchen, shop_id, town, budget, budget_euro, cooking, brands, cook_time, goal_kg').eq('token', token).maybeSingle();
  if (error) throw error;
  if (!link?.enabled) return null;

  const today = maltaToday(now);
  const monday = mondayOf(today);
  const [request, approved, saved, runs, bought, bands, logged, checkins] = await Promise.all([
    admin.from('meal_plan_requests').select('source').eq('id', link.request_id).single(),
    // A plan edited after its tick can fail its checks again: then it waits for the coach, like an unapproved one.
    admin.from('meal_plans').select('id, state').eq('request_id', link.request_id).not('approved_at', 'is', null).in('status', ['ready', 'generated'])
      .order('version', { ascending: false }).limit(1).maybeSingle(),
    admin.from('meal_plan_client_meals').select('day, slot, choice, choice_plan_id, eaten, other, other_note, other_kcal').eq('link_id', link.id).gte('day', monday).lte('day', plusDays(monday, 13)),
    kitchenRuns(admin, link.id),
    admin.from('meal_plan_shopping').select('week, ingredient_id').eq('link_id', link.id).eq('bought', true).in('week', [monday, plusDays(monday, 7)]),
    foodBands(admin),
    admin.from('meal_plan_client_meals').select('day, eaten, other').eq('link_id', link.id).lte('day', today),
    admin.from('meal_plan_progress').select('day, weight_kg, hunger, energy').eq('link_id', link.id).order('day'),
  ]);
  for (const r of [request, approved, saved, bought, logged, checkins]) if (r.error) throw r.error;
  if (!hasClientPage(request.data!.source)) return null;
  const state = approved.data?.state as PlanState | undefined;
  if (!approved.data || !state?.recipes?.length || !state.targets || !state.intake) return null;

  const planId = approved.data.id;
  const plan = buildClientPlan({
    planId, state, saved: (saved.data ?? []) as SavedMeal[], training: link.training, today,
    // A rebuilt plan has its own targets and food rules: recipes made on the old one stop showing.
    kitchen: link.kitchen as SavedKitchen | null, runs: runs.filter((r) => r.plan_id === planId), now: now.getTime(), area: link, cooking: link.cooking, time: link.cook_time, bands,
  });
  // Every run on this link counts towards the limit, also those from before a rebuild.
  plan.kitchen.left = runsLeft(runs, now.getTime());
  plan.shops = await pricesFor(admin, [...new Set(plan.recipes.flatMap((r) => r.ingredients.map((i) => i.id)))], today, link.brands);
  plan.shopId = plan.shops.find((s) => s.id === link.shop_id)?.id ?? plan.shops[0]?.id ?? null;
  plan.bought = (bought.data ?? []).map((b) => `${b.week}|${b.ingredient_id}`);
  // Weight stays off the page for anyone the plan's own rules hold back from losing it.
  const weight = !state.targets.flags.some((f) => f.code === 'underweight' || f.code === 'under_18');
  plan.progress = {
    checkins: (checkins.data ?? []).map(toCheckIn).map((c) => (weight ? c : { ...c, kg: null })),
    goalKg: weight && link.goal_kg !== null ? Number(link.goal_kg) : null, weight,
    ...countMeals((logged.data ?? []).map((r) => ({ day: r.day, eaten: r.eaten, other: isOtherSize(r.other) ? { size: r.other, note: null, kcal: 0 } : null })), plan.slots.length),
    portions: state.adjusted?.at(-1)?.day ?? null,
  };
  return { linkId: link.id, planId, firstOpenedAt: link.first_opened_at, plan, body: { heightCm: state.intake.targets.heightCm, kg: planKg(state) } };
}

export type PlanAction =
  | { action: 'open' }
  | { action: 'swap'; day: string; slot: string; choice: string }
  | { action: 'eat'; day: string; slot: string; eaten: boolean }
  /** Had something else, or skipped it; size null undoes it */
  | { action: 'other'; day: string; slot: string; size: OtherSize | null; note?: string }
  | { action: 'training'; training: TrainingTime }
  /** What they always have, and what they love, as food keys */
  | { action: 'kitchen'; have: string[]; love: string[] }
  /** Four new options for one meal, or for 'every' meal */
  | { action: 'cook_from_kitchen'; slot: string }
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
export async function savePlanAction(admin: Admin, open: OpenPlan, body: unknown): Promise<{ kitchenRuns: string[] } | void> {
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
    const slots = plan.slots.map((s) => s.slot).filter((s) => b.slot === 'every' || s === b.slot);
    if (!slots.length) throw new PlanSaveError('That meal is not in this plan.');
    return { kitchenRuns: await startKitchen(admin, open, slots) };
  }
  if (b.action === 'time') {
    if (!isCookTime(b.time)) throw new PlanSaveError('Pick one of the cooking times.');
    const { error } = await admin.from('meal_plan_links').update({ cook_time: b.time, updated_at: now }).eq('id', linkId);
    if (error) throw error;
    return;
  }
  if (b.action === 'checkin' || b.action === 'goal') {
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
    const [hunger, energy] = [b.hunger ?? null, b.energy ?? null];
    if ((hunger !== null && !isHunger(hunger)) || (energy !== null && !isEnergy(energy))) throw new PlanSaveError('Pick one of the answers.');
    if (kg === null && !hunger && !energy) throw new PlanSaveError('Fill in at least one part.');
    const last = plan.progress.checkins.findLast((c) => c.kg !== null && c.day !== plan.today)?.kg ?? open.body.kg;
    if (kg !== null && looksWrong(kg, last)) throw new PlanSaveError('That’s very different from before. Check the number, or message your coach.');
    const { error } = await admin.from('meal_plan_progress').upsert({ link_id: linkId, day: plan.today, weight_kg: kg, hunger, energy, updated_at: now }, { onConflict: 'link_id,day' });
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
  if (b.action !== 'swap' && b.action !== 'eat' && b.action !== 'other') throw new PlanSaveError('Unknown action.');

  const slot = plan.slots.find((s) => s.slot === b.slot)?.slot;
  if (!slot) throw new PlanSaveError('That meal is not in this plan.');
  // Yesterday is allowed so a page left open past midnight still saves to the day it shows.
  const last = b.action !== 'swap' ? plan.today : plusDays(mondayOf(plan.today), 13);
  if (!isDay(b.day) || b.day < plusDays(plan.today, -1) || b.day > last) throw new PlanSaveError('That day can’t be changed.');

  const row = { link_id: linkId, day: b.day, slot, updated_at: now };
  if (b.action === 'eat') {
    if (typeof b.eaten !== 'boolean') throw new PlanSaveError('Unknown action.');
    const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, eaten: b.eaten, other: null, other_note: null, other_kcal: null }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (b.action === 'other') {
    if (b.size !== null && !isOtherSize(b.size)) throw new PlanSaveError('Unknown action.');
    if (b.note !== undefined && typeof b.note !== 'string') throw new PlanSaveError('Unknown action.');
    const note = (b.note ?? '').replace(/\s+/g, ' ').trim();
    if (note.length > NOTE_MAX) throw new PlanSaveError('That note is too long.');
    const meal = plan.days.find((d) => d.date === b.day)?.meals.find((m) => m.slot === slot);
    // On a Monday, yesterday is in last week, which the page no longer holds: go by what's set aside for that meal.
    const planned = meal ? plannedKcal(plan, meal) : plan.slots.find((s) => s.slot === slot)!.kcal;
    const { error } = await admin.from('meal_plan_client_meals').upsert(
      { ...row, eaten: false, other: b.size, other_note: b.size ? note || null : null, other_kcal: b.size ? roughKcal(planned, b.size) : null },
      { onConflict: 'link_id,day,slot' },
    );
    if (error) throw error;
    return;
  }
  if (b.choice !== EATING_OUT && !plan.recipes.some((r) => r.key === b.choice && r.slot === slot)) throw new PlanSaveError('That recipe is not in this plan.');
  const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, choice: b.choice as string, choice_plan_id: open.planId }, { onConflict: 'link_id,day,slot' });
  if (error) throw error;
}
