import type { P2027MemberRow } from '@/lib/supabase/database.types';
import { RESTRICTIVE_LABEL } from '@/lib/project2027/questions';

// A member's onboarding form, written for a coach to take in quickly: their
// goal, the things to watch out for, then every answer in short grouped cards.
// Coach-only: it includes health answers.

const NOTHING = /^(none|no|nope|nothing|nil|n\/?a|-|–)?[.!]?$/i;
/** the answer, or null when they left it empty or wrote "None" */
const real = (v: string | null) => (v && !NOTHING.test(v.trim()) ? v.trim() : null);

type Watch = { label: string; detail: string; health?: boolean };

/** Answers that should change how you coach them. Nothing here is a diagnosis: it repeats what they wrote. */
export function watchOuts(m: P2027MemberRow): Watch[] {
  const out: Watch[] = [];
  const health = real(m.health_notes);
  if (health) out.push({ label: 'Injury or condition', detail: health, health: true });
  if (m.appetite_medication) out.push({ label: 'Medication', detail: 'Takes something that affects appetite or weight', health: true });
  const avoid = real(m.foods_avoid);
  if (avoid) out.push({ label: "Won't eat, or allergic", detail: avoid });
  const diet = m.dietary_choices.filter((d) => d !== 'None');
  if (diet.length) out.push({ label: 'Diet', detail: diet.join(', ') });
  if (m.stress >= 7) out.push({ label: 'High stress', detail: `${m.stress} out of 10` });
  if (Number(m.sleep_hours) < 6.5) out.push({ label: 'Short sleep', detail: `${Number(m.sleep_hours)} hours a night` });
  if (m.avg_steps !== null && m.avg_steps < 5000) out.push({ label: 'Low steps', detail: `${m.avg_steps.toLocaleString('en-GB')} a day` });
  if (m.training_days === '0') out.push({ label: 'Not training yet', detail: '0 days a week right now' });
  if (m.eating_out_per_week === '5+') out.push({ label: 'Eats out a lot', detail: '5 or more times a week' });
  if (m.alcohol_per_week === '8–14' || m.alcohol_per_week === '15+') out.push({ label: 'Alcohol', detail: `${m.alcohol_per_week} drinks a week` });
  return out;
}

export default function Onboarding({ m, open, photos }: { m: P2027MemberRow; open: boolean; photos: React.ReactNode }) {
  const goal = m.main_goal === 'Other' && m.main_goal_other ? m.main_goal_other : m.main_goal;
  const watch = watchOuts(m);
  const training = m.training_days === '0' ? 'Not training' : `${m.training_days} ${m.training_days === '1' ? 'day' : 'days'} a week`;
  return (
    <section className="mt-5">
      <div className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-3xs font-semibold uppercase tracking-wider text-brand">Their goal · {goal}</h2>
        <p className="mt-2 whitespace-pre-wrap text-base font-semibold leading-snug">{m.agreed_goal}</p>
        <p className="mt-3 text-2xs text-neutral-500">Why it matters to them</p>
        <p className="mt-0.5 whitespace-pre-wrap text-sm text-neutral-700">{m.why_it_matters}</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile k="Start weight" v={`${Number(m.weight_kg)} kg`} />
          <Tile k="Training now" v={training} />
          <Tile k="Sleep" v={`${Number(m.sleep_hours)} hours`} />
          <Tile k="Stress" v={`${m.stress} / 10`} />
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-border bg-surface p-4">
        <h2 className="text-3xs font-semibold uppercase tracking-wider text-brand">Watch out for</h2>
        {watch.length === 0 && <p className="mt-2 text-sm text-neutral-500">Nothing stood out in their answers.</p>}
        <ul className="mt-2 flex flex-col divide-y divide-border">
          {watch.map((w) => (
            <li key={w.label} className="flex gap-3 py-2 text-sm">
              <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${w.health ? 'bg-ibf-red' : 'bg-amber-400'}`} />
              <span className="min-w-0"><span className="font-medium">{w.label}: </span><span className="whitespace-pre-wrap text-neutral-700">{w.detail}</span></span>
            </li>
          ))}
        </ul>
      </div>

      <details open={open} className="group mt-3 rounded-xl border border-border bg-surface">
        <summary className="flex cursor-pointer list-none items-center justify-between p-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          Full onboarding form
          <span className="text-xs font-medium text-brand-dark"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
        </summary>
        <div className="grid gap-x-8 gap-y-6 border-t border-border p-4 sm:grid-cols-2">
          <Block title="Daily life">
            <Row k="Job" v={m.job} />
            <Row k="Work hours" v={m.work_hours} />
            <Row k="Steps a day" v={m.avg_steps?.toLocaleString('en-GB') ?? null} />
            <Row k="Sleep" v={`${Number(m.sleep_hours)} hours`} />
            <Row k="Stress" v={`${m.stress} out of 10`} />
          </Block>
          <Block title="Body and training">
            <Row k="Height" v={`${Number(m.height_cm)} cm`} />
            <Row k="Start weight" v={`${Number(m.weight_kg)} kg`} />
            <Row k="Waist" v={m.waist_cm != null ? `${Number(m.waist_cm)} cm` : null} />
            <Row k="Trains now" v={training} />
            <Row k="Type" v={m.training_type} />
          </Block>
          <Block title="Food">
            <Row k="Loves" v={m.foods_love} />
            <Row k="Won't eat" v={m.foods_avoid} />
            <Row k="Diet" v={m.dietary_choices.join(', ')} />
            <Row k="Meals a day" v={m.meals_per_day} />
            <Row k="Cooking" v={m.cooking_ability} />
            <Row k="Eats out" v={`${m.eating_out_per_week} times a week`} />
            <Row k="Alcohol" v={m.alcohol_per_week === 'None' ? 'None' : `${m.alcohol_per_week} drinks a week`} />
          </Block>
          <Block title="Health (private)">
            <Row k="Injuries or conditions" v={m.health_notes} />
            <Row k="Restrictive eating history" v={RESTRICTIVE_LABEL[m.restrictive_eating]} />
            <Row k="Appetite or weight medication" v={m.appetite_medication ? 'Yes' : 'No'} />
          </Block>
          <section className="sm:col-span-2">
            <h3 className="text-3xs font-semibold uppercase tracking-wider text-brand">Photos at the start</h3>
            {photos}
          </section>
        </div>
      </details>
    </section>
  );
}

function Tile({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg bg-neutral-50 px-3 py-2">
      <div className="text-2xs text-neutral-500">{k}</div>
      <div className="mt-0.5 text-sm font-semibold">{v}</div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-1 text-3xs font-semibold uppercase tracking-wider text-brand">{title}</h3>
      <dl className="flex flex-col divide-y divide-border">{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: string | null }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <dt className="w-28 shrink-0 text-neutral-500">{k}</dt>
      <dd className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${v ? '' : 'text-neutral-400'}`}>{v || 'Not answered'}</dd>
    </div>
  );
}
