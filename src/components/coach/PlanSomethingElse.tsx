import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { OTHER_LABEL } from '@/lib/clientPlan/charge';
import { offPlanWeek, type OffPlanWeek } from '@/lib/clientPlan/server';
import { dayName, shortDate } from '@/lib/clientPlan/week';

// Meals Vitality clients logged as "I had something else" or "Skipped it" on
// their private plan page in the last seven days, so the coach can see who may
// need a message. Only shows; nothing is ever sent from here.
export default async function PlanSomethingElse() {
  const supabase = await createClient();
  // Read as the signed-in user first: row level security only gives these rows to the coach.
  const { data: requests } = await supabase.from('meal_plan_requests').select('id, full_name, email, phone, is_test').eq('source', 'vitality');
  let weeks: OffPlanWeek[] | null = null;
  try {
    weeks = await offPlanWeek(createAdminClient(), (requests ?? []).map((r) => r.id));
  } catch (err) {
    console.error('something else list failed', err instanceof Error ? err.message : 'unknown');
  }
  const people = new Map((requests ?? []).map((r) => [r.id, r]));

  return (
    <section className="bg-surface border border-border rounded-xl px-4 py-4 mb-5">
      <h2 className="text-sm font-semibold">Had something else</h2>
      <p className="text-2xs text-neutral-400 mb-3">
        Last 7 days, from clients&apos; plan pages. Most first. Calories are a rough guess. Nothing is sent to them.
      </p>
      {!weeks && <p className="text-sm text-status-bad-text">Couldn&apos;t load this list. Refresh to try again.</p>}
      {weeks?.length === 0 && <p className="text-sm text-neutral-400">No one has logged anything else this week.</p>}
      {!!weeks?.length && (
        <ul className="flex flex-col divide-y divide-border">
          {weeks.map((w) => {
            const person = people.get(w.requestId)!;
            const skipped = w.meals.filter((m) => m.size === 'skipped').length;
            const other = w.meals.length - skipped;
            return (
              <li key={w.requestId} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-medium">{person.full_name}</span>
                  {person.is_test && <span className="text-3xs font-medium uppercase tracking-wide rounded-full border border-border px-2 py-0.5 text-neutral-500">Test</span>}
                  <span className="text-2xs text-neutral-500">
                    {[other && `${other} something else`, skipped && `${skipped} skipped`, `${w.planned} from the plan`].filter(Boolean).join(' · ')}
                  </span>
                  <span className="flex gap-3 text-2xs sm:ml-auto">
                    {person.phone && <a href={`tel:${person.phone.replace(/[^\d+]/g, '')}`} className="text-brand-dark hover:underline">{person.phone}</a>}
                    {person.email && <a href={`mailto:${person.email}`} className="text-brand-dark hover:underline">Email</a>}
                  </span>
                </div>
                <ul className="mt-1.5 flex flex-col gap-1 text-2xs text-neutral-600">
                  {w.meals.map((m) => (
                    <li key={`${m.day}|${m.slot}`} className="break-words">
                      <span className="text-neutral-400">{dayName(m.day).slice(0, 3)} {shortDate(m.day)}, {m.slot}:</span>{' '}
                      {OTHER_LABEL[m.size]}{m.size !== 'skipped' && `, about ${m.kcal.toLocaleString('en-GB')} kcal (rough guess)`}
                      {m.note && <span className="text-neutral-800"> “{m.note}”</span>}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
