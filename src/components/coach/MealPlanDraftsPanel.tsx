import { createAdminClient } from '@/lib/supabase/admin';
import { gmailConfigured, gmailConnection } from '@/lib/gmail';
import { DraftsButton, GmailNotice } from '@/components/coach/MealPlanDraftsButton';

const fmt = (d: string) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

// Top of the IronBodyFit meal-plans page: is Gmail connected, how many plans
// are ticked and waiting, the button to make the drafts now, and the last
// few drafts made. Auth/role guard lives in coach/layout.tsx.
export default async function MealPlanDraftsPanel() {
  const admin = createAdminClient();
  const [connection, { count: waiting }, { data: drafts }] = await Promise.all([
    gmailConnection(admin),
    admin.from('meal_plans').select('id', { count: 'exact', head: true }).not('approved_at', 'is', null).is('drafted_at', null),
    admin.from('meal_plan_drafts').select('id, location, plan_ids, status, error, created_at').order('created_at', { ascending: false }).limit(4),
  ]);
  const configured = gmailConfigured();

  return (
    <section className="bg-surface border border-border rounded-xl px-4 py-4 mb-5">
      <GmailNotice />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Tuesday drafts</h2>
          <p className="text-2xs text-neutral-500">
            {connection
              ? <>Every Tuesday morning the ticked plans go into Gmail drafts ({connection.email}) — one per gym, a PDF per plan. {waiting ? <b className="text-brand-dark">{waiting} ticked plan{waiting === 1 ? '' : 's'} waiting.</b> : 'Nothing ticked is waiting.'}</>
              : configured
                ? 'Connect your Gmail once so the app can make the Tuesday drafts (it can only create drafts — you always press send).'
                : 'Gmail isn’t set up yet: the Google sign-in keys (GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET) need adding in Vercel.'}
          </p>
        </div>
        {connection
          ? <DraftsButton disabled={!waiting} />
          : configured && <a href="/api/google/gmail/connect" className="rounded-lg bg-brand text-white px-4 py-2 text-sm font-medium">Connect Gmail</a>}
        {connection && <a href="/api/google/gmail/connect" className="text-2xs text-neutral-400 hover:underline">Reconnect</a>}
      </div>
      {drafts && drafts.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-2xs text-neutral-500">
          {drafts.map((d) => (
            <li key={d.id}>
              {fmt(d.created_at)} · {d.location} · {d.plan_ids.length} plan{d.plan_ids.length === 1 ? '' : 's'} ·{' '}
              {d.status === 'drafted' ? <span className="text-status-warn-text font-medium">waiting in Gmail drafts</span>
                : d.status === 'sent' ? <span className="text-status-good-text font-medium">left drafts (sent)</span>
                : d.status === 'failed' ? <span className="text-status-bad-text font-medium">failed: {d.error}</span>
                : d.status}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
