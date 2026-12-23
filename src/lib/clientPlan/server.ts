// The private plan link: making it, turning it off, opening it and saving what
// the client does. Every read and write goes through openPlan(), which checks
// the link and that the plan is approved. Server-only.
import { randomBytes } from 'node:crypto';
import type { createAdminClient } from '@/lib/supabase/admin';
import { hasClientPage } from '@/lib/mealPlan/brands';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import { EATING_OUT, TRAINING_TIMES, type ClientPlan, type TrainingTime } from './plan';
import { buildClientPlan, type SavedMeal } from './view';
import { isDay, maltaToday, mondayOf, plusDays } from './week';

type Admin = ReturnType<typeof createAdminClient>;

/** A choice or date the client isn't allowed to save. */
export class PlanSaveError extends Error {}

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

// ── the client's side ───────────────────────────────────────────────────────
type OpenPlan = { linkId: string; planId: string; firstOpenedAt: string | null; plan: ClientPlan };

/** The plan behind a link, or null when the link is wrong or off, the plan isn't one of Vitality's own, or no version of it is approved. */
export async function openPlan(admin: Admin, token: string, now = new Date()): Promise<OpenPlan | null> {
  if (!TOKEN_RE.test(token)) return null;
  const { data: link, error } = await admin.from('meal_plan_links').select('id, request_id, enabled, training, first_opened_at').eq('token', token).maybeSingle();
  if (error) throw error;
  if (!link?.enabled) return null;

  const today = maltaToday(now);
  const [request, approved, saved] = await Promise.all([
    admin.from('meal_plan_requests').select('source').eq('id', link.request_id).single(),
    // A plan edited after its tick can fail its checks again: then it waits for the coach, like an unapproved one.
    admin.from('meal_plans').select('id, state').eq('request_id', link.request_id).not('approved_at', 'is', null).in('status', ['ready', 'generated'])
      .order('version', { ascending: false }).limit(1).maybeSingle(),
    admin.from('meal_plan_client_meals').select('day, slot, choice, choice_plan_id, eaten').eq('link_id', link.id).gte('day', mondayOf(today)).lte('day', plusDays(mondayOf(today), 13)),
  ]);
  for (const r of [request, approved, saved]) if (r.error) throw r.error;
  if (!hasClientPage(request.data!.source)) return null;
  const state = approved.data?.state as PlanState | undefined;
  if (!approved.data || !state?.recipes?.length || !state.targets || !state.intake) return null;

  return {
    linkId: link.id, planId: approved.data.id, firstOpenedAt: link.first_opened_at,
    plan: buildClientPlan({ planId: approved.data.id, state, saved: (saved.data ?? []) as SavedMeal[], training: link.training, today }),
  };
}

export type PlanAction =
  | { action: 'open' }
  | { action: 'swap'; day: string; slot: string; choice: string }
  | { action: 'eat'; day: string; slot: string; eaten: boolean }
  | { action: 'training'; training: TrainingTime };

/** Saves one thing the client did. Swaps can only use a recipe for that meal from this client's own approved plan. */
export async function savePlanAction(admin: Admin, open: OpenPlan, body: unknown): Promise<void> {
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
  if (b.action !== 'swap' && b.action !== 'eat') throw new PlanSaveError('Unknown action.');

  const slot = plan.slots.find((s) => s.slot === b.slot)?.slot;
  if (!slot) throw new PlanSaveError('That meal is not in this plan.');
  // Yesterday is allowed so a page left open past midnight still saves to the day it shows.
  const last = b.action === 'eat' ? plan.today : plusDays(mondayOf(plan.today), 13);
  if (!isDay(b.day) || b.day < plusDays(plan.today, -1) || b.day > last) throw new PlanSaveError('That day can’t be changed.');

  const row = { link_id: linkId, day: b.day, slot, updated_at: now };
  if (b.action === 'eat') {
    if (typeof b.eaten !== 'boolean') throw new PlanSaveError('Unknown action.');
    const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, eaten: b.eaten }, { onConflict: 'link_id,day,slot' });
    if (error) throw error;
    return;
  }
  if (b.choice !== EATING_OUT && !plan.recipes.some((r) => r.key === b.choice && r.slot === slot)) throw new PlanSaveError('That recipe is not in this plan.');
  const { error } = await admin.from('meal_plan_client_meals').upsert({ ...row, choice: b.choice as string, choice_plan_id: open.planId }, { onConflict: 'link_id,day,slot' });
  if (error) throw error;
}
