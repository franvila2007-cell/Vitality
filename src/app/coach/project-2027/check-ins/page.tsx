import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import P2027Tabs from '@/components/project2027/coach/P2027Tabs';
import { callDay, P2027_START, P2027_WEEKS, prettyDate, weekEnd, weekStart } from '@/lib/project2027/config';
import { timingFor } from '@/lib/project2027/stats';
import { waLink } from '@/lib/crm/constants';

// Who has and hasn't sent this week's check-in, so Sunday night's chase list is one screen.
export const metadata = { title: 'Check-ins this week · Vitality' };

export default async function Project2027CheckinsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const sp = await searchParams;
  const t = timingFor();
  const asked = Number(sp.week);
  const week = Number.isInteger(asked) && asked >= 1 && asked <= P2027_WEEKS ? asked : t.currentWeek;

  const supabase = await createClient();
  const [{ data: members }, { data: checkins }] = await Promise.all([
    supabase.from('p2027_members').select('id, first_name, last_name, whatsapp, status').order('first_name'),
    supabase.from('p2027_checkins').select('member_id, week_number, created_at, weight_kg, biggest_struggle, need_from_francesco').eq('week_number', week),
  ]);
  const inByMember = new Map((checkins ?? []).map((c) => [c.member_id, c]));
  const active = (members ?? []).filter((m) => m.status === 'active');
  const waiting = active.filter((m) => !inByMember.has(m.id));
  const done = active.filter((m) => inByMember.has(m.id));
  const inactive = (members ?? []).filter((m) => m.status !== 'active' && inByMember.has(m.id));

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 page-fade-in">
      <P2027Tabs active="checkins" />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-h1 font-semibold">Week {week} check-ins</h1>
        <div className="flex items-center gap-1 text-xs">
          {week > 1 && <Link href={`/coach/project-2027/check-ins?week=${week - 1}`} className="rounded-full border border-border px-2.5 py-1 text-neutral-500 hover:text-neutral-800">← Week {week - 1}</Link>}
          {week < P2027_WEEKS && <Link href={`/coach/project-2027/check-ins?week=${week + 1}`} className="rounded-full border border-border px-2.5 py-1 text-neutral-500 hover:text-neutral-800">Week {week + 1} →</Link>}
        </div>
      </div>
      <p className="text-sm text-neutral-500 mt-1 mb-5">
        {prettyDate(weekStart(week))} – {prettyDate(weekEnd(week))} · due Sunday · group call Thursday {prettyDate(callDay(week))}
        {t.phase === 'before' && <> · Programme starts {prettyDate(P2027_START)}</>}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <section>
          <h2 className="text-3xs font-semibold uppercase tracking-wider text-ibf-red mb-2">Not in yet ({waiting.length})</h2>
          <div className="flex flex-col gap-2">
            {waiting.length === 0 && <p className="text-sm text-neutral-400">{active.length === 0 ? 'No active members yet.' : 'Everyone is in.'}</p>}
            {waiting.map((m) => (
              <div key={m.id} className="flex items-center gap-3 bg-surface border border-border rounded-xl px-4 py-2.5">
                <Link href={`/coach/project-2027/${m.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">{m.first_name} {m.last_name}</Link>
                <a href={waLink(m.whatsapp)} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-full border border-border px-2.5 py-1 text-2xs font-medium text-brand-dark hover:bg-brand-light">WhatsApp</a>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2 className="text-3xs font-semibold uppercase tracking-wider text-brand mb-2">Submitted ({done.length + inactive.length})</h2>
          <div className="flex flex-col gap-2">
            {done.length + inactive.length === 0 && <p className="text-sm text-neutral-400">Nobody yet.</p>}
            {[...done, ...inactive].map((m) => {
              const c = inByMember.get(m.id)!;
              return (
                <Link key={m.id} href={`/coach/project-2027/${m.id}`} className="bg-surface border border-border rounded-xl px-4 py-2.5 hover:bg-neutral-50">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.first_name} {m.last_name}</span>
                    <span className="text-2xs text-neutral-400">{Number(c.weight_kg)} kg · {new Date(c.created_at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Malta' })}</span>
                  </div>
                  {c.need_from_francesco && <p className="mt-1 text-2xs text-brand-dark">Needs: {c.need_from_francesco}</p>}
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
