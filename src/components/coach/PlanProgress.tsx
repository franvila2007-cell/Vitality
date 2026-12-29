import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { progressForCoach, type ProgressForCoach } from '@/lib/clientPlan/adjust';
import { ENERGY, felt, HUNGER } from '@/lib/clientPlan/progress';
import { shortDate } from '@/lib/clientPlan/week';
import PortionsButton from './PortionsButton';

// Check-ins from Vitality clients' plan pages, and new portions when their
// weight has really changed. A plan only changes when the coach taps the button.
const kg = (n: number) => `${Number(n.toFixed(1))} kg`;

export default async function PlanProgress() {
  const supabase = await createClient();
  // Read as the signed-in user first: row level security only gives these rows to the coach.
  const { data: requests } = await supabase.from('meal_plan_requests').select('id, full_name, is_test').eq('source', 'vitality');
  let clients: ProgressForCoach[] | null = null;
  try {
    clients = await progressForCoach(createAdminClient(), (requests ?? []).map((r) => r.id));
  } catch (err) {
    console.error('progress list failed', err instanceof Error ? err.message : 'unknown');
  }
  const people = new Map((requests ?? []).map((r) => [r.id, r]));
  return (
    <section className="bg-surface border border-border rounded-xl px-4 py-4 mb-5">
      <h2 className="text-sm font-semibold">Check-ins and portions</h2>
      <p className="text-2xs text-neutral-400 mb-3">From clients&apos; plan pages. Portions only change when you tap the button. Nothing is sent to them.</p>
      {!clients && <p className="text-sm text-status-bad-text">Couldn&apos;t load this list. Refresh to try again.</p>}
      {clients?.length === 0 && <p className="text-sm text-neutral-400">No check-ins yet.</p>}
      {!!clients?.length && (
        <ul className="flex flex-col divide-y divide-border">
          {clients.map((c) => {
            const person = people.get(c.requestId)!;
            const last = c.checkins.at(-1)!;
            // Someone can log just their weight now, so how they felt may be from an earlier day.
            const mood = c.checkins.findLast(felt);
            const w = c.checkins.filter((x) => x.kg !== null);
            const s = c.suggestion;
            return (
              <li key={c.requestId} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-medium">{person.full_name}</span>
                  {person.is_test && <span className="text-3xs font-medium uppercase tracking-wide rounded-full border border-border px-2 py-0.5 text-neutral-500">Test</span>}
                  <span className="text-2xs text-neutral-500">Last check-in {shortDate(last.day)}</span>
                </div>
                <p className="mt-1 text-2xs text-neutral-600">
                  {[
                    w.length > 1 ? `${kg(w[0].kg!)} to ${kg(w.at(-1)!.kg!)} since ${shortDate(w[0].day)}` : w.length === 1 ? kg(w[0].kg!) : null,
                    c.goalKg !== null && `goal ${kg(c.goalKg)}`,
                    mood?.hunger && `meals: ${HUNGER[mood.hunger].toLowerCase()}`,
                    mood?.energy && `energy: ${ENERGY[mood.energy].toLowerCase()}`,
                  ].filter(Boolean).join(' · ')}
                </p>
                {s && (
                  <div className="mt-2 rounded-lg border border-border px-3 py-3">
                    <p className="text-sm">Their plan was made for {kg(s.fromKg)} and they&apos;re now about {kg(s.toKg)}. The same rules give <b>{s.toKcal.toLocaleString('en-GB')} kcal</b> a day instead of {s.fromKcal.toLocaleString('en-GB')}.</p>
                    {s.notes.map((n) => <p key={n} className="mt-1 text-2xs text-status-warn-text">{n}</p>)}
                    <PortionsButton planId={c.planId} kcal={s.toKcal} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
