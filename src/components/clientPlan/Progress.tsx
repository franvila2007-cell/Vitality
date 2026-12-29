import Image from 'next/image';
import { useState } from 'react';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { ENERGY, HUNGER, parseKg, roadmap, towardsGoal, type Energy, type Hunger } from '@/lib/clientPlan/progress';
import { plusDays, shortDate } from '@/lib/clientPlan/week';
import { Icon } from './parts';
import type { PlanActions } from './PlanApp';
import WeightChart from './WeightChart';
import styles from './plan.module.css';

const THANKS: Record<Hunger, string> = {
  hungry: 'Your next new recipes will be more filling, with the same calories.',
  right: 'Great. We’ll keep it like this.',
  full: 'Your next new recipes will be lighter on the plate, with the same calories.',
};
const kgText = (n: number) => `${Number(n.toFixed(1))} kg`;

function Choice<K extends string>({ label, options, value, onPick }: { label: string; options: Record<K, string>; value: K | null; onPick: (k: K | null) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div>{(Object.keys(options) as K[]).map((k) => <button type="button" key={k} aria-pressed={value === k} onClick={() => onPick(value === k ? null : k)}>{options[k]}</button>)}</div>
    </fieldset>
  );
}

function CheckInForm({ plan, act, onDone }: { plan: ClientPlan; act: PlanActions; onDone: () => void }) {
  const today = plan.progress.checkins.find((c) => c.day === plan.today);
  const [kg, setKg] = useState(today?.kg ? String(today.kg) : '');
  const [hunger, setHunger] = useState<Hunger | null>(today?.hunger ?? null);
  const [energy, setEnergy] = useState<Energy | null>(today?.energy ?? null);
  const [wrong, setWrong] = useState(false);
  return (
    <form className={styles.checkin} onSubmit={(e) => {
      e.preventDefault();
      const n = parseKg(kg);
      if (kg.trim() && n === null) return setWrong(true);
      act.checkin({ kg: n, hunger, energy });
      onDone();
    }}>
      <Choice label="How full did your meals leave you?" options={HUNGER} value={hunger} onPick={setHunger} />
      <Choice label="How was your energy?" options={ENERGY} value={energy} onPick={setEnergy} />
      {plan.progress.weight && (
        <label>Your weight <small>if you want to</small>
          <span><input inputMode="decimal" autoComplete="off" value={kg} onChange={(e) => { setKg(e.target.value); setWrong(false); }} aria-invalid={wrong} aria-describedby="kg-help" />kg</span>
        </label>
      )}
      {plan.progress.weight && <p id="kg-help" className={styles.note} role={wrong ? 'alert' : undefined}>{wrong ? 'Type it like 72.5.' : 'Best in the morning, before breakfast.'}</p>}
      <div className={styles.acts}><button className={styles.primary} disabled={!kg.trim() && !hunger && !energy}>Save my check-in</button></div>
    </form>
  );
}

function Goal({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const { goalKg, checkins } = plan.progress;
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState(goalKg === null ? '' : String(goalKg));
  const part = towardsGoal(checkins, goalKg);
  if (open) {
    return (
      <form className={styles.goal} onSubmit={(e) => { e.preventDefault(); const n = parseKg(kg); if (kg.trim() && n === null) return; act.goal(n); setOpen(false); }}>
        <label>Goal weight<span><input autoFocus inputMode="decimal" autoComplete="off" value={kg} onChange={(e) => setKg(e.target.value)} />kg</span></label>
        <button className={styles.primary}>{kg.trim() ? 'Save' : 'No goal'}</button>
      </form>
    );
  }
  if (goalKg === null) return <p><button className={styles.link} onClick={() => setOpen(true)}>Set a goal weight</button></p>;
  return (
    <div className={styles.toGoal}>
      <p><span>{part === 1 ? 'Goal reached. Well done.' : <>Goal: <b>{kgText(goalKg)}</b></>}</span><button className={styles.link} onClick={() => setOpen(true)}>Change</button></p>
      {part !== null && <div role="progressbar" aria-label="Way to your goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><b style={{ width: `${part * 100}%` }} /><i /><i /><i /></div>}
    </div>
  );
}

const ROW = 104;
/** Where each stop sits on the winding road, from the left. */
const BEND = [34, 62, 78, 62, 34, 22, 40];

function Road({ plan }: { plan: ClientPlan }) {
  const stops = roadmap(plan.progress);
  const now = stops.findIndex((s) => !s.done);
  const xy = stops.map((_, i) => [BEND[i % BEND.length], i * ROW + 34]);
  const line = (n: number) => xy.slice(0, n).map(([x, y], i) => (i ? `C${xy[i - 1][0]} ${y - ROW / 2} ${x} ${y - ROW / 2} ${x} ${y}` : `M${x} ${y}`)).join(' ');
  return (
    <ol className={styles.road}>
      <svg width={112} height={stops.length * ROW} aria-hidden><path d={line(stops.length)} /><path data-done d={line(now < 0 ? stops.length : now + 1)} /></svg>
      {stops.map((s, i) => (
        <li key={s.key} data-state={s.done ? 'done' : i === now ? 'now' : 'later'} style={{ '--x': `${BEND[i % BEND.length]}px` } as React.CSSProperties}>
          <i>{i === now ? <Image src="/vitto/day-charged.webp" alt="" width={112} height={112} /> : s.done ? <Icon name="tick" /> : i === stops.length - 1 ? <Image src="/vitto/trophy.webp" alt="" width={88} height={88} /> : i + 1}</i>
          <div>
            <h3>{s.title}</h3>
            <p>{s.done ? 'Done' : s.about}</p>
            {!s.done && s.of > 1 && s.at > 0 && <p><b>{s.at} of {s.of}</b> {s.unit}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** How it's going: a short weekly check-in, the road ahead, and their weight if they want to track it. */
export default function Progress({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const { progress } = plan;
  const last = progress.checkins.at(-1);
  const recent = last && last.day > plusDays(plan.today, -7);
  const [editing, setEditing] = useState(false);
  const weights = progress.checkins.flatMap((c) => (c.kg === null ? [] : [{ day: c.day, kg: c.kg }]));
  const change = weights.length > 1 ? weights.at(-1)!.kg - weights[0].kg : 0;
  const next = roadmap(progress).find((s) => !s.done);
  return (
    <div className={`${styles.section} ${styles.progressPage}`}>
      <p className={styles.eyebrow}>My progress</p>
      <h1>{next ? <>Next stop: <em>{next.title.replace(/^First/, 'first')}</em></> : <>You did <em>all of it.</em></>}</h1>
      <p className={styles.lead}>{progress.meals ? `${progress.meals} ${progress.meals === 1 ? 'meal' : 'meals'} logged so far. Missed a day? Nothing is lost.` : 'Every meal you log moves you along the road.'}</p>

      <section className={styles.panel}>
        {recent && !editing ? (
          <div role="status">
            <h2>Checked in <em>{last.day === plan.today ? 'today' : `on ${shortDate(last.day)}`}</em></h2>
            <p>{last.hunger ? THANKS[last.hunger] : 'Thanks for telling us.'}{last.energy === 'low' && ' Your coach can see your energy is low too.'}</p>
            <p><button className={styles.link} onClick={() => setEditing(true)}>{last.day === plan.today ? 'Change it' : 'Check in again'}</button></p>
          </div>
        ) : (
          <>
            <h2>How was <em>your week?</em></h2>
            <p>Once a week is plenty. It takes 10 seconds and shapes your next recipes.</p>
            <CheckInForm plan={plan} act={act} onDone={() => setEditing(false)} />
          </>
        )}
      </section>

      <h2 className={styles.roadTitle}>Your <em>roadmap</em></h2>
      <Road plan={plan} />

      {progress.weight && weights.length > 0 && (
        <section className={styles.panel}>
          <h2>Your <em>weight</em></h2>
          <p className={styles.kg}><strong>{kgText(weights.at(-1)!.kg)}</strong>{weights.length > 1 && <span>{Math.abs(change) < 0.05 ? 'The same as' : `${kgText(Math.abs(change))} ${change < 0 ? 'down' : 'up'} since`} {shortDate(weights[0].day)}</span>}</p>
          {weights.length > 1 ? <WeightChart points={weights} goal={progress.goalKg} /> : <p>Your line starts with your next check-in.</p>}
          <Goal plan={plan} act={act} />
          <p className={styles.note}>Weight moves up and down from day to day. The line over a few weeks is what counts.</p>
          <p className={styles.note}>{progress.portions ? `Your coach updated your portions for your new weight on ${shortDate(progress.portions)}.` : 'As your weight changes, your coach checks if your portions should too.'}</p>
          {weights.length > 1 && <details><summary>All my weights</summary><table><tbody>{weights.toReversed().map((w) => <tr key={w.day}><th scope="row">{shortDate(w.day)}</th><td>{kgText(w.kg)}</td></tr>)}</tbody></table></details>}
        </section>
      )}
      <p className={styles.note}>Only you and your coach see this. Anyone with your link can open your plan, so keep it to yourself.</p>
    </div>
  );
}
