import { useState } from 'react';
import { EXTRA, pastDays } from '@/lib/clientPlan/log';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { KINDS, liftProgress, liftText } from '@/lib/clientPlan/training';
import { dayName, mondayOf, plusDays, shortDate } from '@/lib/clientPlan/week';
import { Icon, num } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

/** Meals, training and weight of this week at a glance. */
export function WeekNumbers({ plan }: { plan: ClientPlan }) {
  const monday = mondayOf(plan.today);
  const meals = pastDays(plan).filter((d) => d.day >= monday).flatMap((d) => d.meals).filter((m) => m.slot !== EXTRA && m.name !== 'Skipped').length;
  const kg = plan.progress.weight ? plan.progress.checkins.findLast((c) => c.kg !== null)?.kg : null;
  const trained = plan.sessions.filter((s) => s.day >= monday).length;
  return (
    <dl className={styles.numbers}>
      <div><dd>{meals}</dd><dt>{meals === 1 ? 'meal' : 'meals'} this week</dt></div>
      <div><dd>{trained}</dd><dt>{trained === 1 ? 'training' : 'trainings'} this week</dt></div>
      {plan.progress.weight && <div><dd>{kg ? <>{kg}<small> kg</small></> : '–'}</dd><dt>weight now</dt></div>}
    </dl>
  );
}

/** Calories by day, a week at a time. Tap a day to see its meals. Going over the line changes nothing: no colours, no comments. */
export function FoodTracker({ plan }: { plan: ClientPlan }) {
  const days = pastDays(plan);
  const thisWeek = mondayOf(plan.today);
  const [week, setWeek] = useState(thisWeek);
  const [picked, setPicked] = useState(plan.today);
  const goal = plan.slots.reduce((a, s) => a + s.kcal, 0);
  const cols = Array.from({ length: 7 }, (_, i) => plusDays(week, i)).map((day) => {
    const meals = days.find((d) => d.day === day)?.meals ?? [];
    return { day, meals, kcal: meals.reduce((a, m) => a + m.kcal, 0) };
  });
  const top = Math.max(goal * 1.15, ...cols.map((c) => c.kcal));
  const at = cols.find((c) => c.day === picked) ?? cols[0];
  const label = (slot: string) => (slot === EXTRA ? 'Snacks and drinks' : slot.replace(/^./, (c) => c.toUpperCase()));
  const oldest = days[0]?.day ?? plan.today;
  const go = (by: number) => { const w = plusDays(week, by * 7); setWeek(w); setPicked(w === thisWeek ? plan.today : w); };
  return (
    <section className={styles.panel}>
      <h2>Your <em>food</em></h2>
      <div className={styles.weekNav}>
        <button aria-label="Week before" disabled={week <= mondayOf(oldest)} onClick={() => go(-1)}><Icon name="left" /></button>
        <p aria-live="polite">{week === thisWeek ? 'This week' : `${shortDate(week)} to ${shortDate(plusDays(week, 6))}`}</p>
        <button aria-label="Week after" disabled={week >= thisWeek} onClick={() => go(1)}><Icon name="right" /></button>
      </div>
      <div className={styles.cols} style={{ '--goal': goal / top } as React.CSSProperties}>
        <p><span>Your plan, {num(goal)} kcal</span></p>
        {cols.map((c) => (
          <button key={c.day} aria-pressed={c.day === at.day} disabled={c.day > plan.today} aria-label={`${dayName(c.day)}: ${c.meals.length ? `${num(c.kcal)} kcal` : 'nothing logged'}`} onClick={() => setPicked(c.day)}>
            <span><i style={{ transform: `scaleY(${c.kcal / top})` }} /></span>{dayName(c.day)[0]}
          </button>
        ))}
      </div>
      <div key={at.day} className={styles.dayMeals}>
        <h3>{at.day === plan.today ? 'Today' : `${dayName(at.day)} ${shortDate(at.day)}`}{at.meals.length > 0 && <span>{num(at.kcal)} kcal</span>}</h3>
        {at.meals.length ? <ul>{at.meals.map((m) => <li key={m.slot}><div><small>{label(m.slot)}</small>{m.name}</div><b>{num(m.kcal)} kcal</b></li>)}</ul> : <p>{at.day === plan.today ? 'Nothing logged yet. Your meals show up here.' : 'Nothing logged. That’s fine.'}</p>}
      </div>
      <p className={styles.note}>Meals that weren’t from your plan are a rough guess.</p>
    </section>
  );
}

/** Sessions so far and how each lift has moved. */
export function TrainingTracker({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const recent = plan.sessions.toReversed().slice(0, 5);
  const lifts = liftProgress(plan.sessions).filter((l) => l.times > 1).slice(0, 6);
  return (
    <section className={styles.panel}>
      <h2>Your <em>training</em></h2>
      {recent.length ? (
        <ul className={styles.sessions}>
          {recent.map((s) => (
            <li key={`${s.day}|${s.kind}`}>
              <div><b>{KINDS[s.kind]}</b><span>{shortDate(s.day)}{s.minutes !== null && `, ${s.minutes} min`}</span></div>
              {s.lifts.length > 0 && <p>{s.lifts.map((l) => <span key={l.name}>{l.name}: {liftText(l)}</span>)}</p>}
            </li>
          ))}
        </ul>
      ) : <p>Weights, a walk, a class. It all counts.</p>}
      {lifts.length > 0 && (
        <>
          <h3>Getting stronger</h3>
          <table><tbody>{lifts.map((l) => <tr key={l.name}><th scope="row">{l.name}</th><td>{l.best > l.first ? `${l.first} kg to ${l.best} kg` : `${l.best} kg`}</td></tr>)}</tbody></table>
        </>
      )}
      <button className={styles.addOne} onClick={() => act.open({ type: 'train', day: plan.today })}><Icon name="plus" />Log my training</button>
    </section>
  );
}
