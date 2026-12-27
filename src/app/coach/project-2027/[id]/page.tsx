import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import WeekChart from '@/components/challenge/WeekChart';
import { AppInviteButton, CallsAttended, StatusSelect } from '@/components/project2027/coach/MemberControls';
import FlagChips from '@/components/project2027/coach/FlagChips';
import { PHOTO_BUCKET, P2027_WEEKS, prettyDate } from '@/lib/project2027/config';
import { byWeek, callsHeld, creditFor, summarise, timingFor } from '@/lib/project2027/stats';
import { RESTRICTIVE_LABEL } from '@/lib/project2027/questions';
import { waLink } from '@/lib/crm/constants';

// One Project 2027 member: onboarding answers, every check-in as a timeline, a
// weight chart, photos and the EUR400 credit tracker. Coach-only (layout + RLS).
// Health answers appear only here.
export const metadata = { title: 'Reinvention member · Vitality' };

const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Malta' });

export default async function P2027MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: m } = await supabase.from('p2027_members').select('*').eq('id', id).maybeSingle();
  if (!m) notFound();
  const { data: checkins } = await supabase.from('p2027_checkins').select('*').eq('member_id', id).order('created_at', { ascending: false });

  const t = timingFor();
  const s = summarise(m, checkins ?? [], t);
  const g = creditFor(s, t);
  const weeks = byWeek(s.checkins);
  const weightPoints = [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([week, c]) => ({ week, value: Number(c.weight_kg) }));
  const waistPoints = [...weeks.entries()].sort((a, b) => a[0] - b[0]).filter(([, c]) => c.waist_cm != null).map(([week, c]) => ({ week, value: Number(c.waist_cm) }));

  // Short-lived links to the private photos (the row above was only readable by the coach).
  const paths = [...m.photo_paths, ...s.checkins.flatMap((c) => c.photo_paths)];
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await createAdminClient().storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
    for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }

  const goal = m.main_goal === 'Other' && m.main_goal_other ? m.main_goal_other : m.main_goal;
  const stateStyle = { ok: 'bg-brand-light text-brand-dark', bad: 'bg-ibf-red-light text-ibf-red', pending: 'bg-neutral-100 text-neutral-500' } as const;
  const stateMark = { ok: '✓', bad: '✗', pending: '·' } as const;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 page-fade-in">
      <Link href="/coach/project-2027" className="text-sm text-neutral-500 hover:text-neutral-800">← Reinvention</Link>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <h1 className="text-h1 font-semibold">{m.first_name} {m.last_name}</h1>
        <FlagChips r={s} dueWeek={t.dueWeek} isSunday={t.isSunday} />
        <StatusSelect id={m.id} status={m.status} />
      </div>
      <p className="text-sm text-neutral-500 mt-1">
        {m.age} years · {m.gender} · {Number(m.height_cm)} cm · start {Number(m.weight_kg)} kg{m.waist_cm != null ? ` · waist ${Number(m.waist_cm)} cm` : ''} · {goal}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a href={waLink(m.whatsapp)} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-dark hover:underline">WhatsApp {m.whatsapp}</a>
        <a href={`mailto:${m.email}`} className="text-brand-dark hover:underline">{m.email}</a>
      </div>
      <p className="text-2xs text-neutral-400 mt-2">
        Joined {when(m.created_at)} · agreed to the terms and to storing health information {when(m.health_consent_at)}
      </p>

      {s.restrictive && (
        <div className="mt-5 rounded-xl border border-ibf-red/30 bg-ibf-red-light p-4">
          <p className="text-sm font-semibold text-ibf-red">Restrictive or disordered eating: {RESTRICTIVE_LABEL[m.restrictive_eating]}</p>
          <p className="mt-1 text-sm text-neutral-700">Worth a private conversation before you push on food targets.</p>
        </div>
      )}

      <section className="mt-5 bg-surface border border-border rounded-xl p-4">
        <h2 className="text-3xs font-semibold uppercase tracking-wider text-brand">Vitality app</h2>
        <p className="mt-2 text-sm">
          {m.client_id
            ? <>Account created{m.app_invite_sent_at ? <> · welcome email sent {when(m.app_invite_sent_at)}</> : <> · <span className="text-ibf-red">welcome email not sent</span></>}</>
            : <span className="text-ibf-red">No app account yet</span>}
        </p>
        {m.app_invite_note && <p className="mt-1 text-2xs text-ibf-red">{m.app_invite_note}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <AppInviteButton id={m.id} hasAccount={!!m.client_id} />
          {m.client_id && <Link href={`/coach/clients/${m.client_id}`} className="text-xs font-medium text-brand-dark hover:underline">Open their client page →</Link>}
        </div>
      </section>

      <section className="mt-5 bg-surface border border-border rounded-xl p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-3xs font-semibold uppercase tracking-wider text-brand">€400 coaching credit</h2>
          <span className={`rounded-full px-2 py-0.5 text-3xs font-semibold ${g.onTrack ? 'bg-brand-light text-brand-dark' : 'bg-ibf-red-light text-ibf-red'}`}>{g.onTrack ? 'On track' : 'Off track'}</span>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {g.checks.map((c) => (
            <li key={c.label} className="flex items-center gap-2 text-sm">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-2xs font-bold ${stateStyle[c.state]}`}>{stateMark[c.state]}</span>
              <span className="flex-1">{c.label}</span>
              <span className="text-2xs text-neutral-500">{c.detail}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 border-t border-border pt-3">
          <CallsAttended id={m.id} value={m.calls_attended} held={callsHeld(t.today)} />
        </div>
        <p className="mt-3 text-2xs text-neutral-400">
          If they do all of this and still miss their written goal, they get a €400 credit towards 1-1 coaching. They must claim in writing by {prettyDate(g.claimBy)} 2027. Count a recording as attended only if they had a genuine reason, told you, and watched it before the next call. The goal, the training and following the plan are your call.
        </p>
      </section>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <WeekChart title={`Weight (start ${Number(m.weight_kg)} kg)`} unit="kg" points={weightPoints} weeks={P2027_WEEKS} />
        <WeekChart title="Waist" unit="cm" points={waistPoints} weeks={P2027_WEEKS} />
      </div>

      <h2 className="mt-8 text-sm font-semibold">Check-ins ({weeks.size} of {P2027_WEEKS} weeks)</h2>
      {s.checkins.length === 0 && <p className="mt-2 text-sm text-neutral-400">No check-ins yet.</p>}
      <div className="mt-3 flex flex-col gap-3">
        {s.checkins.map((c) => (
          <article key={c.id} className="bg-surface border border-border rounded-xl p-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-semibold">Week {c.week_number}</h3>
              <span className="text-2xs text-neutral-400">{when(c.created_at)}</span>
            </div>
            <p className="mt-1 text-2xs text-neutral-500">
              {Number(c.weight_kg)} kg{c.waist_cm != null ? ` · waist ${Number(c.waist_cm)} cm` : ''} · {c.avg_steps.toLocaleString('en-GB')} steps · {c.sessions_completed} sessions · food logged {c.days_food_logged}/7
            </p>
            <p className="mt-1 text-2xs text-neutral-500">Sleep {c.sleep_quality} · energy {c.energy} · hunger {c.hunger} · stress {c.stress} (out of 10)</p>
            <dl className="mt-3 flex flex-col gap-2 text-sm">
              <div><dt className="text-2xs text-neutral-500">Biggest win</dt><dd className="whitespace-pre-wrap">{c.biggest_win}</dd></div>
              <div><dt className="text-2xs text-neutral-500">Biggest struggle</dt><dd className="whitespace-pre-wrap">{c.biggest_struggle}</dd></div>
              {c.need_from_francesco && <div><dt className="text-2xs text-neutral-500">Needs from you</dt><dd className="whitespace-pre-wrap font-medium">{c.need_from_francesco}</dd></div>}
            </dl>
            <Photos paths={c.photo_paths} urls={urls} />
          </article>
        ))}
      </div>

      <h2 className="mt-8 text-sm font-semibold">Onboarding answers</h2>
      <div className="mt-3 bg-surface border border-border rounded-xl p-4 flex flex-col gap-6">
        <Block title="Photos at the start"><Photos paths={m.photo_paths} urls={urls} empty="None uploaded." /></Block>
        <Block title="Goal">
          <Row k="Main goal" v={goal} />
          <Row k="Goal agreed on the call" v={m.agreed_goal} />
          <Row k="Why it matters" v={m.why_it_matters} />
        </Block>
        <Block title="Lifestyle">
          <Row k="Job" v={m.job} />
          <Row k="Work hours" v={m.work_hours} />
          <Row k="Training days a week" v={m.training_days} />
          <Row k="Type of training" v={m.training_type} />
          <Row k="Average daily steps" v={m.avg_steps?.toLocaleString('en-GB') ?? null} />
          <Row k="Sleep" v={`${Number(m.sleep_hours)} hours`} />
          <Row k="Stress" v={`${m.stress} / 10`} />
        </Block>
        <Block title="Food">
          <Row k="Meals per day" v={m.meals_per_day} />
          <Row k="Foods they love" v={m.foods_love} />
          <Row k="Foods they won’t eat" v={m.foods_avoid} />
          <Row k="Dietary choices" v={m.dietary_choices.join(', ')} />
          <Row k="Cooking" v={m.cooking_ability} />
          <Row k="Eating out per week" v={m.eating_out_per_week} />
          <Row k="Alcohol per week" v={m.alcohol_per_week} />
        </Block>
        <Block title="Health (private)">
          <Row k="Injuries or conditions" v={m.health_notes} />
          <Row k="Restrictive or disordered eating history" v={RESTRICTIVE_LABEL[m.restrictive_eating]} />
          <Row k="Medication that affects appetite or weight" v={m.appetite_medication ? 'Yes' : 'No'} />
        </Block>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-3xs font-semibold uppercase tracking-wider text-brand mb-2">{title}</h3>
      <dl className="flex flex-col gap-3">{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: string | null }) {
  if (!v) return null;
  return (
    <div>
      <dt className="text-2xs text-neutral-500">{k}</dt>
      <dd className="text-sm whitespace-pre-wrap">{v}</dd>
    </div>
  );
}

function Photos({ paths, urls, empty }: { paths: string[]; urls: Map<string, string>; empty?: string }) {
  const shown = paths.filter((p) => urls.has(p));
  if (!shown.length) return empty ? <p className="text-sm text-neutral-400">{empty}</p> : null;
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      {shown.map((p) => (
        <a key={p} href={urls.get(p)} target="_blank" rel="noopener noreferrer" className="block aspect-[3/4] overflow-hidden rounded-lg border border-border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urls.get(p)} alt={`${p.split('/').pop()?.split('.')[0]} photo`} className="h-full w-full object-cover" />
        </a>
      ))}
    </div>
  );
}
