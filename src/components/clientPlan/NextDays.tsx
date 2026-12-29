import { orderOf } from '@/lib/clientPlan/log';
import { dayTotals, type ClientPlan } from '@/lib/clientPlan/plan';
import { dayName, plusDays, shortDate } from '@/lib/clientPlan/week';
import { num, Photo } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

/** The six days after today laid out as plates. Tap one to put it on the table. */
export default function NextDays({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const days = plan.days.filter((d) => d.date > plan.today).slice(0, 6);
  return (
    <section className={styles.ahead}>
      <p className={styles.eyebrow}>Coming up</p>
      <h2>Your week is <em>already sorted</em></h2>
      <p className={styles.lead}>Tap a plate to see it, cook it or spin it for something else.</p>
      <div className={styles.days}>
        {days.map((d) => (
          <article key={d.date} aria-label={`${dayName(d.date)} ${shortDate(d.date)}`}>
            <header><h3>{d.date === plusDays(plan.today, 1) ? 'Tomorrow' : dayName(d.date)}</h3><p>{shortDate(d.date)}<span>{num(dayTotals(plan, d.meals).kcal)} kcal</span></p></header>
            {d.meals.map((m) => {
              const r = plan.recipes.find((x) => x.key === m.choice) ?? null;
              return (
                <button key={m.slot} onClick={() => { act.show(d.date, m.slot); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  <span className={styles.mini}><i><Photo recipe={r} sizes="96px" /></i></span>
                  <span><small>{plan.slots.find((s) => s.slot === m.slot)!.label}</small><strong>{r?.name ?? (orderOf(plan, m.order)?.name || 'Eating out')}</strong></span>
                </button>
              );
            })}
          </article>
        ))}
      </div>
    </section>
  );
}
