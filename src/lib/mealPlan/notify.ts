// Emails the coach about automated meal plans, through Resend:
//   ready        → "<Name>" + a link to the review screen, ready for the tick
//   needs_review → something needs fixing on the review screen first, and what
//   failed       → the build kept erroring
// Each plan is emailed once (meal_plans.notified_at). Sent to NOTIFY_EMAIL
// from Resend's shared sender, which on the free plan can only deliver to
// the Resend account's own address. Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';
import type { PlanState } from './pipeline';
import type { Issue } from './validate';
import { hasClientPage } from './brands';
import { ibfLocation } from './questions';
import type { Answers } from '@/lib/assessment/questions';

type Admin = ReturnType<typeof createAdminClient>;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function sendCoachEmail(subject: string, html: string, text: string, opts: { to?: string; from?: string } = {}): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const to = opts.to ?? process.env.NOTIFY_EMAIL;
  if (!key || !to) throw new Error('RESEND_API_KEY or NOTIFY_EMAIL is not set');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: opts.from ?? 'Vitality Meal Plans <onboarding@resend.dev>', to: [to], subject, html, text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend rejected the email (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

function summary(state: PlanState): string {
  const t = state.targets;
  if (!t) return '';
  return `${t.meals.length} meals a day · ${t.targetKcal} kcal (maintenance ${t.maintenanceKcal}) · Protein ${t.protein} g · Carbs ${t.carbs} g · Fat ${t.fat} g`;
}

function emailFor(row: { id: string; status: string; issues: unknown; state: unknown; last_error: string | null; request_id: string }, name: string, appUrl: string, source: string | undefined) {
  const ownPage = hasClientPage(source);
  const next = ownPage ? 'Look it over and approve it, then send them their private link.' : "Look it over and tick it — it then goes into Tuesday's draft to the gym.";
  const state = row.state as PlanState;
  const issues = (row.issues ?? []) as Issue[];
  const review = issues.filter((i) => i.level === 'review').map((i) => i.message);
  const blockers = issues.filter((i) => i.level === 'blocker').map((i) => i.message);
  const note = state.intake?.rules.exclusionNote;
  const reviewPage = `${appUrl}/coach/meal-plans/review/${row.id}`;

  if (row.status === 'ready') {
    const lines = [summary(state), note ?? '', ...(review.length ? ['', 'Please check:', ...review.map((r) => `- ${r}`)] : ['', 'All checks passed.'])].filter((l, i) => l || i > 0);
    return {
      subject: `New ${ownPage ? 'Vitality' : 'Iron BodyFit'} meal plan: ${name}`,
      text: `${name}\n${reviewPage}\n\n${lines.join('\n')}\n\n${next}`,
      html: `<h2 style="margin:0 0 4px">${esc(name)}</h2><p style="margin:0 0 16px"><a href="${esc(reviewPage)}">Review and tick the plan →</a></p><p>${esc(summary(state))}${note ? `<br>${esc(note)}` : ''}</p>${review.length ? `<p><b>Please check:</b></p><ul>${review.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '<p>All checks passed.</p>'}<p>${next}</p>`,
    };
  }
  const reasons = row.status === 'failed' ? [row.last_error ?? 'The build kept failing.'] : blockers.length ? blockers : review;
  const link = row.status === 'failed' ? `${appUrl}/coach/meal-plans/test/${row.request_id}` : reviewPage;
  return {
    subject: `Meal plan needs your attention: ${name}`,
    text: `${name}\nFix these before you can tick the plan:\n${reasons.map((r) => `- ${r}`).join('\n')}\n\nOpen the plan: ${link}`,
    html: `<h2 style="margin:0 0 4px">${esc(name)}</h2><p>Fix these before you can tick the plan:</p><ul>${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul><p><a href="${esc(link)}">Open the plan →</a></p>`,
  };
}

/**
 * Emails every plan that has reached an end state and hasn't been emailed
 * yet — all of them in ONE email. Several separate emails sent within the
 * same second from Resend's shared address were sometimes silently dropped
 * by Gmail, so a batch is always a single message.
 */
export async function notifyPlans(admin: Admin, appUrl: string): Promise<number> {
  const { data: rows } = await admin.from('meal_plans')
    .select('id, request_id, status, issues, state, last_error')
    .is('notified_at', null).in('status', ['ready', 'needs_review', 'failed'])
    .order('updated_at').limit(10);
  if (!rows?.length) return 0;

  // Claim first so two workers never send the same plan twice.
  const { data: claimedRows } = await admin.from('meal_plans').update({ notified_at: new Date().toISOString() })
    .in('id', rows.map((r) => r.id)).is('notified_at', null).select('id');
  const claimedIds = new Set((claimedRows ?? []).map((r) => r.id));
  const claimed = rows.filter((r) => claimedIds.has(r.id));
  if (!claimed.length) return 0;

  const { data: requests } = await admin.from('meal_plan_requests').select('id, full_name, answers, source').in('id', claimed.map((r) => r.request_id));
  const parts = claimed.map((row) => {
    const request = requests?.find((q) => q.id === row.request_id);
    // "Maria Borg (Sliema)" — which IronBodyFit they train at, when the form asked.
    const location = ibfLocation(request?.answers as Answers | undefined);
    const name = `${request?.full_name ?? 'A client'}${location ? ` (${location})` : ''}`;
    return { name, ready: row.status === 'ready', ...emailFor(row, name, appUrl, request?.source) };
  });

  const ready = parts.filter((p) => p.ready);
  const attention = parts.filter((p) => !p.ready);
  const subject = parts.length === 1 ? parts[0].subject
    : [ready.length ? `New ${claimed.some((c) => hasClientPage(requests?.find((q) => q.id === c.request_id)?.source)) ? '' : 'Iron BodyFit '}meal plans: ${ready.map((p) => p.name).join(', ')}` : '', attention.length ? `${attention.length} need your attention` : ''].filter(Boolean).join(' · ');
  const hr = '<hr style="border:none;border-top:1px solid #ddd;margin:24px 0">';
  const html = parts.map((p) => p.html).join(hr);
  const text = parts.map((p) => p.text).join('\n\n────────────\n\n');

  try {
    await sendCoachEmail(subject, html, text);
    return claimed.length;
  } catch (err) {
    console.error('meal plan email failed', { planIds: [...claimedIds], message: err instanceof Error ? err.message : String(err) });
    await admin.from('meal_plans').update({ notified_at: null }).in('id', [...claimedIds]);
    return 0;
  }
}
