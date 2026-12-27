import { createClient } from '@/lib/supabase/server';
import { getInboxCounts } from '@/lib/coach/formInboxes';
import { InboxTabs } from '@/components/coach/FormInboxes';
import { answerPicks } from '@/lib/assessment/questions';
import { AREAS, average, scoreColour, weakest } from '@/lib/community/questions';

// Free community check-ups from the public /community form. Auth/role guard lives in
// coach/layout.tsx, and RLS only returns rows to the coach anyway.
export const metadata = { title: 'Community · Vitality' };

const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Bar({ n }: { n: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
      <div className="h-full rounded-full" style={{ width: `${n * 10}%`, background: scoreColour(n) }} />
    </div>
  );
}

export default async function CommunityPage() {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from('community_checkins')
    .select('id, first_name, last_name, email, scores, answers, created_at')
    .order('created_at', { ascending: false })
    .limit(500);
  const counts = await getInboxCounts(supabase);

  // The overview counts each person once, using their latest check-up.
  const latest = new Map<string, NonNullable<typeof rows>[number]>();
  for (const r of rows ?? []) if (!latest.has(r.email.toLowerCase())) latest.set(r.email.toLowerCase(), r);
  const people = [...latest.values()];
  const avg = (id: string) => (people.length ? people.reduce((s, p) => s + (Number(p.scores[id]) || 0), 0) / people.length : 0);
  const struggles = new Map<string, number>();
  const goals = new Map<string, number>();
  for (const p of people) {
    if (p.answers.struggle) struggles.set(p.answers.struggle, (struggles.get(p.answers.struggle) ?? 0) + 1);
    for (const g of answerPicks(p.answers.goal)) goals.set(g, (goals.get(g) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 page-fade-in">
      <InboxTabs active="community" counts={counts} />
      <h1 className="text-h1 font-semibold mb-4">Community check-ups ({rows?.length ?? 0})</h1>

      {error && <p className="text-sm text-status-bad-text">Couldn&apos;t load check-ups: {error.message}</p>}
      {!error && rows?.length === 0 && (
        <p className="text-sm text-neutral-400">No check-ups yet. Send people the link to <span className="font-mono">/community</span>.</p>
      )}

      {people.length > 0 && (
        <section className="mb-5 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-3xs font-semibold uppercase tracking-wider text-brand">How everyone is doing · {people.length} {people.length === 1 ? 'person' : 'people'}</h2>
          <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {AREAS.map((a) => (
              <div key={a.id}>
                <div className="flex items-baseline justify-between text-sm"><span>{a.label}</span><span className="tabular-nums text-neutral-500">{avg(a.id).toFixed(1)}</span></div>
                <div className="mt-1"><Bar n={avg(a.id)} /></div>
              </div>
            ))}
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-neutral-600">Where they struggle</h3>
              <ul className="mt-1.5 flex flex-col gap-1 text-sm">
                {top(struggles).map(([k, n]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums text-neutral-500">{n}</span></li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-neutral-600">What they want</h3>
              <ul className="mt-1.5 flex flex-col gap-1 text-sm">
                {top(goals).map(([k, n]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums text-neutral-500">{n}</span></li>)}
              </ul>
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-col gap-2">
        {rows?.map((r) => {
          const weak = weakest(r.scores).slice(0, 2);
          return (
            <details key={r.id} className="group bg-surface border border-border rounded-xl overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-neutral-50">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{r.first_name} {r.last_name}</div>
                  <div className="text-2xs text-neutral-400 truncate">{r.email} · weakest: {weak.map((w) => `${w.label} ${w.score}`).join(', ')}</div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{average(r.scores).toFixed(1)}</span>
                <div className="text-2xs text-neutral-400 shrink-0">{when(r.created_at)}</div>
                <span className="text-neutral-300 transition-transform group-open:rotate-90">›</span>
              </summary>
              <div className="border-t border-border px-4 py-4 flex flex-col gap-4">
                <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                  {AREAS.map((a) => (
                    <div key={a.id}>
                      <div className="flex justify-between text-xs"><span>{a.label}</span><span className="tabular-nums text-neutral-500">{r.scores[a.id] ?? '-'}/10</span></div>
                      <div className="mt-1"><Bar n={Number(r.scores[a.id]) || 0} /></div>
                    </div>
                  ))}
                </div>
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-2xs text-neutral-400">Main goals</dt><dd>{r.answers.goal || '-'}</dd></div>
                  <div><dt className="text-2xs text-neutral-400">Struggles with most</dt><dd>{r.answers.struggle || '-'}</dd></div>
                  {r.answers.message && <div><dt className="text-2xs text-neutral-400">What would help them most</dt><dd className="whitespace-pre-wrap">{r.answers.message}</dd></div>}
                </dl>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
