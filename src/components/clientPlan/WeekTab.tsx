import { useState } from 'react';
import { dayTotals, type ClientDay, type ClientPlan } from '@/lib/clientPlan/plan';
import { dayName, mondayOf, shortDate } from '@/lib/clientPlan/week';
import { num, Photo, Tick } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

export default function WeekTab({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const [ahead, setAhead] = useState(false);
  const thisWeek = plan.days.filter((d) => mondayOf(d.date) === mondayOf(plan.today));
  const shown = ahead ? plan.days.filter((d) => !thisWeek.includes(d)) : thisWeek.filter((d) => d.date >= plan.today);
  const earlier = ahead ? [] : thisWeek.filter((d) => d.date < plan.today);

  const row = (d: ClientDay, past = false) => (
    <section key={d.date} className={styles.day} data-past={past} aria-label={`${dayName(d.date)} ${shortDate(d.date)}`}>
      <div className={styles.dayHead}>
        <h2>{dayName(d.date)}{d.date === plan.today && <em>Today</em>}</h2>
        <p>{shortDate(d.date)}<span>{num(dayTotals(plan, d.meals).kcal)} kcal</span></p>
      </div>
      <div className={styles.dayMeals} data-count={d.meals.length}>
        {d.meals.map((m) => {
          const r = plan.recipes.find((x) => x.key === m.choice) ?? null;
          const s = plan.slots.find((x) => x.slot === m.slot)!;
          return (
            <div key={m.slot} className={styles.cell}>
              <button className={styles.cellOpen} disabled={!r && past} onClick={() => act.open({ type: r ? 'recipe' : 'swap', day: d.date, slot: m.slot })}>
                <span className={styles.cellPhoto}>
                  <Photo recipe={r} sizes="(min-width: 860px) 420px, 60vw" />
                  {m.eaten && <i className={styles.eaten}><Tick /></i>}
                </span>
                <small>{s.label}</small>
                <strong>{r?.name ?? 'Eating out'}</strong>
              </button>
              {!past && <button className={styles.swap} aria-label={`Swap ${dayName(d.date)}’s ${m.slot}`} onClick={() => act.open({ type: 'swap', day: d.date, slot: m.slot })}>Swap</button>}
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <>
      <div className={styles.hero}>
        <div className={`${styles.col} ${styles.weekTop}`}>
          <h1>Your week, already decided</h1>
          <p>Tap a meal to see the recipe. Don’t fancy it? Swap it for another one from your plan.</p>
          <div className={styles.choices} role="group" aria-label="Which week">
            <button aria-pressed={!ahead} onClick={() => setAhead(false)}>This week</button>
            <button aria-pressed={ahead} onClick={() => setAhead(true)}>Next week</button>
          </div>
        </div>
      </div>
      <div className={`${styles.col} ${styles.week}`}>
        {shown.map((d) => row(d))}
        {earlier.length > 0 && <h2 className={styles.earlier}>Earlier this week</h2>}
        {earlier.map((d) => row(d, true))}
      </div>
    </>
  );
}
