import { useState } from 'react';
import { EXTRA, pastDays } from '@/lib/clientPlan/log';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { euro } from '@/lib/clientPlan/shopping';
import { spentIn } from '@/lib/clientPlan/spend';
import { inWeek, liftProgress, liftText, newBests, sessionName, setCount, setText, weekCounts } from '@/lib/clientPlan/training';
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
      <div><dd>{trained}</dd><dt>{trained === 1 ? 'session' : 'sessions'} this week</dt></div>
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

/** Every session they logged, how often they train, and each exercise over time. */
export function TrainingTracker({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const [all, setAll] = useState(false);
  const sessions = plan.sessions.toReversed();
  const lifts = liftProgress(plan.sessions);
  const weeks = weekCounts(plan.sessions, plan.today);
  const top = Math.max(3, ...weeks.map((w) => w.n));
  return (
    <section className={styles.panel}>
      <h2>Your <em>training</em></h2>
      {sessions.length ? (
        <>
          <ol className={styles.weeks} aria-label="Sessions a week">{weeks.map((w) => <li key={w.monday} aria-label={`Week of ${shortDate(w.monday)}: ${w.n}`}><b>{w.n || ''}</b><i style={{ height: `${(w.n / top) * 64}px` }} /><span>{w.monday === mondayOf(plan.today) ? 'Now' : shortDate(w.monday).replace(/ .*/, '')}</span></li>)}</ol>
          <p className={styles.note}>Sessions a week, for the last 8 weeks.</p>
          <h3>Sessions</h3>
          <ul className={styles.sessions}>
            {(all ? sessions : sessions.slice(0, 4)).map((s) => (
              <li key={`${s.day}|${s.kind}`}>
                <button aria-label={`Open ${sessionName(s)} on ${shortDate(s.day)}`} onClick={() => act.open({ type: 'train', day: s.day, kind: s.kind })}>
                  <span><b>{sessionName(s)}</b><span>{[shortDate(s.day), s.minutes !== null && `${s.minutes} min`, s.km !== null && `${s.km} km`, s.lifts.length > 0 && `${setCount(s.lifts)} sets`].filter(Boolean).join(', ')}</span></span>
                  {s.lifts.length > 0 && <small>{s.lifts.map((l) => <span key={l.name}>{l.name}: {liftText(l)}</span>)}</small>}
                  {s.note && <small>“{s.note}”</small>}
                </button>
              </li>
            ))}
          </ul>
          {sessions.length > 4 && <button className={styles.link} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${sessions.length}`}</button>}
        </>
      ) : <p>Weights, a walk, a class. It all counts.</p>}
      {lifts.length > 0 && (
        <>
          <h3>Your exercises</h3>
          <ul className={styles.pickList}>
            {lifts.slice(0, all ? undefined : 6).map((l) => <li key={l.name}><button onClick={() => act.open({ type: 'lift', name: l.name })}><span><b>{l.name}</b><small>Best {setText(l.name, l.best)}{l.times > 1 && l.best !== l.first && `, from ${setText(l.name, l.first)}`}</small></span><Icon name="right" /></button></li>)}
          </ul>
        </>
      )}
      <button className={styles.addOne} onClick={() => act.open({ type: 'train', day: plan.today })}><Icon name="plus" />Start or log a workout</button>
    </section>
  );
}

/** Last week in a few lines. Only what they logged, and only when there is something. */
export function LastWeek({ plan }: { plan: ClientPlan }) {
  const from = plusDays(mondayOf(plan.today), -7);
  const days = pastDays(plan).filter((d) => d.day >= from && d.day < plusDays(from, 7));
  const meals = days.flatMap((d) => d.meals).filter((m) => m.slot !== EXTRA && m.name !== 'Skipped').length;
  const trained = inWeek(plan.sessions, from);
  const minutes = trained.reduce((n, s) => n + (s.minutes ?? 0), 0);
  const bests = trained.flatMap((s) => newBests(plan.sessions, s));
  const spent = spentIn(plan.paid, from);
  const water = plan.days.filter((d) => d.date >= from && d.date < plusDays(from, 7) && d.water > 0);
  const lines = [
    meals > 0 && `${meals} ${meals === 1 ? 'meal' : 'meals'} logged`,
    trained.length > 0 && `${trained.length} ${trained.length === 1 ? 'session' : 'sessions'}${minutes ? `, ${num(minutes)} minutes` : ''}`,
    bests.length > 0 && `New best: ${bests.slice(0, 2).map((b) => `${b.name} ${setText(b.name, b.set)}`).join(' and ')}`,
    water.length > 0 && `Water logged on ${water.length} ${water.length === 1 ? 'day' : 'days'}`,
    spent && `${euro(spent.cents)} on food`,
  ].filter((x) => typeof x === 'string');
  if (!lines.length) return null;
  return (
    <section className={styles.panel}>
      <h2>Last <em>week</em></h2>
      <ul className={styles.recap}>{lines.map((l) => <li key={l}><Icon name="tick" />{l}</li>)}</ul>
    </section>
  );
}
