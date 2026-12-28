import { NextResponse, after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { answerText } from '@/lib/assessment/questions';
import { V_PLAN_SECTIONS } from '@/lib/mealPlan/vPlanQuestions';
import { parseFormSubmission } from '@/lib/assessment/submit';
import { recordFunnelEvent } from '@/lib/crm/ingest';
import { heardInfo } from '@/lib/crm/heard';
import { startAndRun } from '@/lib/mealPlan/worker';

export const runtime = 'nodejs';
// The response goes back straight away; the meal-plan build runs after it.
export const maxDuration = 300;

// Public (no login): a Vitality client requests a V Plan (meal plan). Shares
// meal_plan_requests with the IronBodyFit form, tagged source = 'vitality',
// and is read at /coach/v-plans. Service-role insert for the same reason as
// /api/assessment — see supabase/migrations/0009 and 0010.
export async function POST(req: Request) {
  const parsed = await parseFormSubmission(req, V_PLAN_SECTIONS);
  if ('response' in parsed) return parsed.response;
  const { submissionId, clean } = parsed;

  const started = Date.now();
  const admin = createAdminClient();
  const { data: inserted, error } = await admin.from('meal_plan_requests').upsert(
    {
      submission_id: submissionId,
      full_name: clean.full_name as string,
      email: (clean.email as string).toLowerCase(),
      phone: clean.phone as string,
      answers: clean,
      source: 'vitality',
    },
    { onConflict: 'submission_id', ignoreDuplicates: true }
  ).select('id');

  if (error) {
    console.error('v plan request insert failed', error);
    return NextResponse.json({ error: "We couldn't send your answers. Please try again in a moment." }, { status: 500 });
  }
  // Log it on the CRM contact after the response — never slows or fails the form.
  const heard = heardInfo(clean);
  after(() => recordFunnelEvent(admin, {
    fullName: clean.full_name as string, email: clean.email as string, phone: clean.phone as string,
    source: 'v_plan', form: 'v_plan', submissionId,
    summary: `Requested a Vitality meal plan${clean.goal ? ` · goal: ${answerText(clean.goal)}` : ''}${heard.phrase ? ` · ${heard.phrase}` : ''}`,
    contactSource: heard.source, extra: heard.extra,
  }));
  // Build their plan in the background, once per request (a retried submission
  // inserts nothing). The coach is emailed when it's ready, and the client only
  // gets a link after the coach approves it.
  const requestId = inserted?.[0]?.id;
  if (requestId) {
    after(() => startAndRun(admin, requestId, new URL(req.url).origin, started).catch((err) => {
      console.error('vitality meal plan auto-build failed to start', { requestId, message: err instanceof Error ? err.message : String(err) });
    }));
  }
  return NextResponse.json({ ok: true });
}
