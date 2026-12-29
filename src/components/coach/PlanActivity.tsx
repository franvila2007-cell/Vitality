import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { activityWeek, type Activity } from '@/lib/clientPlan/server';
import { EFFORT, KINDS, liftText } from '@/lib/clientPlan/training';
import { dayName, shortDate } from '@/lib/clientPlan/week';

// Training and tracked calories from Vitality clients' plan pages, last seven
// days. Only shows; nothing is ever sent from here.
export default async function PlanActivity() {
  const supabase = await createClient();
  // Read as the signed-in user first: row level security only gives these rows to the coach.
  const { data: requests } = await supabase.from('meal_plan_requests').select('id, full_name, is_test').eq('source', 'vitality');
  let clients: Activity[] | null = null;
  try {
    clients = await activityWeek(createAdminClient(), (requests ?? []).map((r) => r.id));
  } catch (err) {
    console.error('activity list failed', err instanceof Error ? err.message : 'unknown');
  }
  const people = new Map((requests ?? []).map((r) => [r.id, r]));
  return (
    <section className="bg-surface border border-border rounded-xl px-4 py-4 mb-5">
      <h2 className="text-sm font-semibold">Training and tracking</h2>
      <p className="text-2xs text-neutral-400 mb-3">Last 7 days, from clients&apos; plan pages. Calories count what they logged, so a day with a meal missing looks lower. Nothing is sent to them.</p>
      {!clients && <p className="text-sm text-status-bad-text">Couldn&apos;t load this list. Refresh to try again.</p>}
      {clients?.length === 0 && <p className="text-sm text-neutral-400">Nothing logged this week.</p>}
      {!!clients?.length && (
        <ul className="flex flex-col divide-y divide-border">
          {clients.map((c) => {
            const person = people.get(c.requestId)!;
            return (
              <li key={c.requestId} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-medium">{person.full_name}</span>
                  {person.is_test && <span className="text-3xs font-medium uppercase tracking-wide rounded-full border border-border px-2 py-0.5 text-neutral-500">Test</span>}
                  <span className="text-2xs text-neutral-500">
                    {[`${c.sessions.length} ${c.sessions.length === 1 ? 'training' : 'trainings'}`, `${c.days} ${c.days === 1 ? 'day' : 'days'} with food logged`, c.kcal !== null && `about ${c.kcal.toLocaleString('en-GB')} kcal a day`].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {c.sessions.length > 0 && (
                  <ul className="mt-1.5 flex flex-col gap-1 text-2xs text-neutral-600">
                    {c.sessions.map((s) => (
                      <li key={`${s.day}|${s.kind}`} className="break-words">
                        <span className="text-neutral-400">{dayName(s.day).slice(0, 3)} {shortDate(s.day)}:</span> {s.title ? `${s.title} (${KINDS[s.kind].toLowerCase()})` : KINDS[s.kind]}{s.minutes !== null && `, ${s.minutes} min`}{s.km !== null && `, ${s.km} km`}{s.effort && `, felt: ${EFFORT[s.effort].toLowerCase()}`}
                        {s.lifts.length > 0 && <span className="text-neutral-800"> {s.lifts.map((l) => `${l.name} ${liftText(l)}`).join(' · ')}</span>}
                        {s.note && <span className="block text-neutral-500">“{s.note}”</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
