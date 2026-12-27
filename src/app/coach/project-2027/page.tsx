import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import P2027Tabs from '@/components/project2027/coach/P2027Tabs';
import { prettyDate, P2027_START, P2027_END } from '@/lib/project2027/config';
import { summarise, timingFor, type MemberSummary } from '@/lib/project2027/stats';
import FlagChips from '@/components/project2027/coach/FlagChips';

// Project 2027: everyone who filled in the onboarding. Coach-only via
// coach/layout.tsx and RLS (the tables have no other policy).
export const metadata = { title: 'Reinvention Programme · Vitality' };

/** their onboarding form or a check-in hasn't been opened yet */
const isNew = (r: MemberSummary) => !r.member.seen_at || r.checkins.some((c) => !c.seen_at);

const kg = (n: number | null) => (n === null ? '–' : `${n} kg`);

export default async function Project2027Page() {
  const supabase = await createClient();
  const t = timingFor();
  const [{ data: members, error }, { data: checkins }] = await Promise.all([
    supabase.from('p2027_members').select('*').order('created_at', { ascending: false }),
    supabase.from('p2027_checkins').select('*'),
  ]);
  const rows = (members ?? []).map((m) => summarise(m, checkins ?? [], t))
    .sort((a, b) => Number(isNew(b)) - Number(isNew(a)) || Number(b.flagged) - Number(a.flagged) || a.member.first_name.localeCompare(b.member.first_name));
  const flagged = rows.filter((r) => r.flagged).length;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 page-fade-in">
      <P2027Tabs active="members" />
      <h1 className="text-h1 font-semibold">Reinvention Programme ({rows.length})</h1>
      <p className="text-sm text-neutral-500 mt-1 mb-4">
        {prettyDate(P2027_START)} – {prettyDate(P2027_END)} 2027 ·{' '}
        {t.phase === 'before' ? 'Starts soon' : t.phase === 'after' ? 'Finished' : `Week ${t.currentWeek} of 12`}
        {flagged > 0 && <> · <span className="font-medium text-ibf-red">{flagged} red flag{flagged === 1 ? '' : 's'}</span></>}
      </p>

      {error && <p className="text-sm text-status-bad-text">Couldn&apos;t load members: {error.message}</p>}
      {!error && rows.length === 0 && (
        <p className="text-sm text-neutral-400">No members yet. They land on <span className="font-mono">/reinvention/onboarding</span> right after paying.</p>
      )}

      <div className="flex flex-col gap-2">
        {rows.map((r) => <MemberRow key={r.member.id} r={r} dueWeek={t.dueWeek} isSunday={t.isSunday} />)}
      </div>
    </div>
  );
}

function MemberRow({ r, dueWeek, isSunday }: { r: MemberSummary; dueWeek: number; isSunday: boolean }) {
  const m = r.member;
  return (
    <Link href={`/coach/project-2027/${m.id}`} className="flex items-center gap-3 bg-surface border border-border rounded-xl px-4 py-3 hover:bg-neutral-50">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{m.first_name} {m.last_name}</span>
          {isNew(r) && <span className="rounded-full bg-ibf-red px-2 py-0.5 text-3xs font-semibold text-white">{m.seen_at ? 'New check-in' : 'New form'}</span>}
          <FlagChips r={r} dueWeek={dueWeek} isSunday={isSunday} />
          {m.status !== 'active' && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-3xs font-medium capitalize text-neutral-500">{m.status}</span>}
        </div>
        <div className="text-2xs text-neutral-500 mt-0.5">
          {m.main_goal === 'Other' && m.main_goal_other ? m.main_goal_other : m.main_goal}
          {' · '}start {kg(Number(m.weight_kg))} → latest {kg(r.latestWeight)}
        </div>
        <div className="text-2xs text-neutral-400 mt-0.5">
          {r.weeksChecked} week{r.weeksChecked === 1 ? '' : 's'} checked in · last{' '}
          {r.lastCheckinAt ? new Date(r.lastCheckinAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Malta' }) : 'none yet'}
        </div>
      </div>
      <span className="text-neutral-300">›</span>
    </Link>
  );
}
