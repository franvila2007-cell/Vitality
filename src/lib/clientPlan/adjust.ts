// New portions for a new weight. The coach decides: a client's check-ins only
// ever lead to a suggestion on /coach/v-plans. The numbers come from the same
// rules that made the plan (targets.ts) with the new weight put in, and the
// same dishes are portioned again by the same fitter. Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';
import type { Answers } from '@/lib/assessment/questions';
import { hasClientPage } from '@/lib/mealPlan/brands';
import { fitPortions } from '@/lib/mealPlan/nutrition';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import type { Recipe } from '@/lib/mealPlan/recipes';
import { blockers, loadPlan, ReviewError, savePlanState } from '@/lib/mealPlan/review';
import { calculateTargets, type Targets } from '@/lib/mealPlan/targets';
import { MIN_CHANGE_KG, planKg, steadyKg, toCheckIn, type CheckIn } from './progress';
import { recipeKeys } from './view';
import { maltaToday } from './week';

type Admin = ReturnType<typeof createAdminClient>;

export type Suggestion = { fromKg: number; toKg: number; from: Targets; to: Targets };
/** What the plan's own rules say for their weight now, or null when it makes no real difference. */
export function suggest(state: PlanState, checkins: CheckIn[]): Suggestion | null {
  // Only weights since the last update say something new.
  const since = state.adjusted?.at(-1)?.day;
  const toKg = steadyKg(checkins.filter((c) => !since || c.day > since));
  const fromKg = planKg(state);
  if (toKg === null || Math.abs(toKg - fromKg) < MIN_CHANGE_KG) return null;
  const to = calculateTargets({ ...state.intake!.targets, weightKg: toKg });
  return to.targetKcal === state.targets!.targetKcal ? null : { fromKg, toKg, from: state.targets!, to };
}

/** The same dish in new amounts, or null when it can't be done well. */
function portion(r: Recipe, targets: Targets): Recipe | null {
  const meal = targets.meals.find((m) => m.slot === r.slot);
  if (!meal) return null;
  const next = { ...r, fit: fitPortions(r.fit.items, meal) };
  // Calories on target and never short of protein. A little more protein than planned is fine.
  return next.fit.ok && next.fit.proteinOffPct >= -0.2 && next.fit.proteinOffPct <= 0.5 ? next : null;
}

/** The coach's tap. Swaps, ticks and kitchen recipes keep pointing at the same dishes. */
export async function updatePortions(admin: Admin, planId: string, /** the calories the coach saw */ expected: number): Promise<void> {
  const { plan, request, state } = await loadPlan(admin, planId);
  if (!hasClientPage(request.source)) throw new ReviewError('This is for Vitality plans only');
  if (!plan.approved_at) throw new ReviewError('Approve the plan first');
  const { data: link, error } = await admin.from('meal_plan_links').select('id').eq('request_id', plan.request_id).single();
  if (error) throw error;
  const { data: rows, error: rowsError } = await admin.from('meal_plan_progress').select('day, weight_kg, hunger, energy').eq('link_id', link.id).order('day');
  if (rowsError) throw rowsError;
  const s = suggest(state, rows.map(toCheckIn));
  if (!s || s.to.targetKcal !== expected) throw new ReviewError('Their numbers have changed. Refresh and look again.');

  const recipes = state.recipes!.map((r) => portion(r, s.to));
  const stuck = state.recipes!.filter((_, i) => !recipes[i]).map((r) => `"${r.name}"`);
  if (stuck.length) throw new ReviewError(`${stuck.join(' and ')} can’t reach the new amounts. Press "New recipe" for ${stuck.length === 1 ? 'it' : 'them'} on the plan first.`);
  const next: PlanState = {
    ...state, targets: s.to, recipes: recipes as Recipe[],
    adjusted: [...(state.adjusted ?? []), { day: maltaToday(), fromKg: s.fromKg, toKg: s.toKg, fromKcal: s.from.targetKcal, toKcal: s.to.targetKcal }],
  };

  // A dish's id holds its amounts, so every saved choice moves to the new id.
  const moved = new Map<string, string>();
  const pair = (before: Recipe[], after: Recipe[]) => { const [a, b] = [recipeKeys(before), recipeKeys(after)]; a.forEach((k, i) => moved.set(k, b[i])); };
  pair(state.recipes!, next.recipes!);
  const { data: runs, error: runsError } = await admin.from('meal_plan_kitchen_runs').select('id, recipes').eq('link_id', link.id).eq('plan_id', planId).eq('status', 'done');
  if (runsError) throw runsError;
  const kitchen = runs.map((run) => {
    // A kitchen dish that can't be portioned well is let go; the plan's own dish takes its place.
    const both = ((run.recipes ?? []) as unknown as Recipe[]).flatMap((r) => { const n = portion(r, s.to); return n ? [{ r, n }] : []; });
    pair(both.map((x) => x.r), both.map((x) => x.n));
    return { id: run.id, recipes: both.map((x) => x.n) };
  });

  const issues = await savePlanState(admin, planId, next, request.answers as Answers);
  if (blockers(issues).length) {
    await savePlanState(admin, planId, state, request.answers as Answers);
    throw new ReviewError(`Not changed: ${blockers(issues).map((i) => i.message).join(' ')}`);
  }
  for (const run of kitchen) {
    const { error: e } = await admin.from('meal_plan_kitchen_runs').update({ recipes: run.recipes as never }).eq('id', run.id);
    if (e) throw e;
  }
  const { data: meals, error: mealsError } = await admin.from('meal_plan_client_meals').select('day, slot, choice').eq('link_id', link.id).eq('choice_plan_id', planId);
  if (mealsError) throw mealsError;
  for (const m of meals) {
    const to = m.choice && moved.get(m.choice);
    if (!to || to === m.choice) continue;
    const { error: e } = await admin.from('meal_plan_client_meals').update({ choice: to }).eq('link_id', link.id).eq('day', m.day).eq('slot', m.slot);
    if (e) throw e;
  }
}

export type ProgressForCoach = { requestId: string; planId: string; checkins: CheckIn[]; goalKg: number | null; suggestion: { fromKg: number; toKg: number; fromKcal: number; toKcal: number; notes: string[] } | null };

/** Every client who has checked in, those with a portion change to look at first. */
export async function progressForCoach(admin: Admin, requestIds: string[]): Promise<ProgressForCoach[]> {
  if (!requestIds.length) return [];
  const { data: links, error } = await admin.from('meal_plan_links').select('id, request_id, goal_kg').in('request_id', requestIds);
  if (error) throw error;
  if (!links.length) return [];
  const { data: rows, error: rowsError } = await admin.from('meal_plan_progress').select('link_id, day, weight_kg, hunger, energy').in('link_id', links.map((l) => l.id)).order('day');
  if (rowsError) throw rowsError;
  const active = links.filter((l) => rows.some((r) => r.link_id === l.id));
  if (!active.length) return [];
  const { data: plans, error: plansError } = await admin.from('meal_plans').select('id, request_id, version, state').in('request_id', active.map((l) => l.request_id)).not('approved_at', 'is', null).in('status', ['ready', 'generated']).order('version', { ascending: false });
  if (plansError) throw plansError;
  return active.flatMap((l): ProgressForCoach[] => {
    const plan = plans.find((p) => p.request_id === l.request_id);
    if (!plan) return [];
    const checkins = rows.filter((r) => r.link_id === l.id).map(toCheckIn);
    const s = suggest(plan.state as unknown as PlanState, checkins);
    return [{
      requestId: l.request_id, planId: plan.id, checkins, goalKg: l.goal_kg === null ? null : Number(l.goal_kg),
      suggestion: s && { fromKg: s.fromKg, toKg: s.toKg, fromKcal: s.from.targetKcal, toKcal: s.to.targetKcal, notes: s.to.flags.map((f) => f.message) },
    }];
  }).sort((a, b) => Number(!!b.suggestion) - Number(!!a.suggestion) || b.checkins.at(-1)!.day.localeCompare(a.checkins.at(-1)!.day));
}
