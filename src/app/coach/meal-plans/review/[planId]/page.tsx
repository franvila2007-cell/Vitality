import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Answers } from '@/lib/assessment/questions';
import type { PlanState } from '@/lib/mealPlan/pipeline';
import type { Issue } from '@/lib/mealPlan/validate';
import { recipeIngredientsLine } from '@/lib/mealPlan/gammaContent';
import { hasClientPage } from '@/lib/mealPlan/brands';
import { kitchenForCoach } from '@/lib/clientPlan/kitchenRuns';
import { activeLinkPath } from '@/lib/clientPlan/server';
import { shortDate } from '@/lib/clientPlan/week';
import { APP_URL } from '@/lib/shareLinks';
import { ibfLocation } from '@/lib/mealPlan/questions';
import MealPlanReview, { type ReviewRecipe } from '@/components/coach/MealPlanReview';

export const dynamic = 'force-dynamic';

const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// One screen per plan: every recipe with its photo, a check mark on each,
// and the coach's tick. Auth/role guard lives in coach/layout.tsx.
export default async function MealPlanReviewPage({ params }: { params: Promise<{ planId: string }> }) {
  const { planId } = await params;
  const admin = createAdminClient();
  const { data: plan } = await admin.from('meal_plans')
    .select('id, request_id, status, state, issues, approved_at, drafted_at, created_at, last_error')
    .eq('id', planId).maybeSingle();
  if (!plan) notFound();
  const { data: request } = await admin.from('meal_plan_requests').select('full_name, phone, answers, source, created_at').eq('id', plan.request_id).single();
  const state = plan.state as PlanState;
  const issues = (plan.issues as Issue[]) ?? [];
  const location = ibfLocation(request?.answers as Answers);

  if (plan.status === 'building' || plan.status === 'failed' || !state.recipes || !state.targets) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Link href="/coach/meal-plans" className="text-2xs text-neutral-500 hover:underline">← Meal plans</Link>
        <h1 className="text-h1 font-semibold mt-2">{request?.full_name}</h1>
        <p className="text-sm text-neutral-500 mt-2">
          {plan.status === 'failed' ? `This plan failed to build: ${plan.last_error ?? 'unknown error'}.` : 'This plan is still being made — check back in a few minutes.'}
        </p>
        <Link href={`/coach/meal-plans/test/${plan.request_id}`} className="text-sm font-medium text-brand-dark hover:underline mt-3 inline-block">Plan details →</Link>
      </div>
    );
  }

  const ownPage = hasClientPage(request?.source);
  const linkPath = ownPage ? await activeLinkPath(admin, plan.request_id) : null;
  const kitchen = ownPage ? await kitchenForCoach(admin, plan.request_id).catch(() => []) : [];
  const t = state.targets;
  const slotLabel = new Map(t.meals.map((m) => [m.slot, m.label]));
  const recipes: ReviewRecipe[] = state.recipes.map((r) => {
    const d = r.fit.nutrition.display;
    const name = r.name;
    return {
      name,
      slot: slotLabel.get(r.slot) ?? r.slot,
      ingredients: recipeIngredientsLine(r),
      method: r.method,
      macros: `${d.kcal} kcal · P ${d.protein}g · C ${d.carbs}g · F ${d.fat}g`,
      fits: r.fit.ok,
      photo: state.photos?.[name]?.url ?? null,
      options: state.photoOptions?.[name] ?? [],
      problems: issues.filter((i) => i.message.includes(`"${name}"`)),
    };
  });

  return (
    <MealPlanReview
      planId={plan.id}
      requestId={plan.request_id}
      name={request?.full_name ?? state.intake?.fullName ?? ''}
      location={location}
      added={fmtDate(request?.created_at ?? plan.created_at)}
      summary={`${t.goalLabel} · ${t.targetKcal} kcal (maintenance ${t.maintenanceKcal}) · P ${t.protein}g · C ${t.carbs}g · F ${t.fat}g · ${t.meals.map((m) => `${m.label} ~${m.kcal}`).join(' · ')}`}
      exclusions={state.intake?.rules.exclusionNote || ''}
      flags={[...(t.flags ?? []).map((f) => f.message), ...(state.intake?.rules.unclear ?? []).map((u) => `Unclear from the form: ${u}`)]}
      issues={issues.filter((i) => !recipes.some((r) => i.message.includes(`"${r.name}"`)))}
      blockerCount={issues.filter((i) => i.level === 'blocker').length}
      approvedAt={plan.approved_at ? fmtDate(plan.approved_at) : null}
      draftedAt={plan.drafted_at ? fmtDate(plan.drafted_at) : null}
      recipes={recipes}
      ownPage={ownPage}
      phone={ownPage ? request?.phone ?? null : null}
      firstName={state.intake?.firstName ?? ''}
      kitchen={kitchen.map((k) => `${shortDate(k.day)}, ${k.slot}: ${k.name} (${k.kcal} kcal, ${k.protein} g protein)`)}
      link={linkPath ? { path: linkPath, url: `${APP_URL}${linkPath}` } : null}
    />
  );
}
