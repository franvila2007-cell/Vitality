import { useState } from 'react';
import { parseKg } from '@/lib/clientPlan/progress';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { COMMON_LIFTS, KINDS, lastLift, liftProgress, MAX_LIFTS, toLifts, type Kind, type Lift, type Session } from '@/lib/clientPlan/training';
import { dayName, plusDays, shortDate } from '@/lib/clientPlan/week';
import { CloseButton, Icon, Sheet } from './parts';
import styles from './plan.module.css';

/** Just today's weight. */
export function WeighSheet({ plan, onSave, onClose }: { plan: ClientPlan; onSave: (kg: number) => void; onClose: () => void }) {
  const weights = plan.progress.checkins.filter((c) => c.kg !== null);
  const today = weights.find((c) => c.day === plan.today);
  const last = weights.findLast((c) => c.day !== plan.today);
  const [kg, setKg] = useState(today ? String(today.kg) : '');
  const [wrong, setWrong] = useState(false);
  return (
    <Sheet label="Log my weight" onClose={onClose} className={`${styles.track} ${styles.weigh}`}>
      <CloseButton onClick={onClose} />
      <form onSubmit={(e) => { e.preventDefault(); const n = parseKg(kg); if (n === null) return setWrong(true); onSave(n); }}>
        <div className={styles.trackBody}>
          <p className={styles.eyebrow}>Today</p>
          <h2>Your <em>weight</em></h2>
          <label className={styles.bigKg}><input autoFocus aria-label="Your weight in kg" inputMode="decimal" autoComplete="off" placeholder="0.0" value={kg} onChange={(e) => { setKg(e.target.value); setWrong(false); }} aria-invalid={wrong} aria-describedby="weigh-help" />kg</label>
          <p id="weigh-help" className={styles.note} role={wrong ? 'alert' : undefined}>{wrong ? 'Type it like 72.5.' : last ? `Last time: ${last.kg} kg on ${shortDate(last.day)}. Up or down a little is normal.` : 'Best in the morning, before breakfast. Once or twice a week is plenty.'}</p>
        </div>
        <footer className={styles.trackFoot}><button className={styles.save} disabled={!kg.trim()}>Save</button></footer>
      </form>
    </Sheet>
  );
}

type Draft = { name: string; kg: string; reps: string; sets: string };
const toDraft = (l: Lift): Draft => ({ name: l.name, kg: l.kg === null ? '' : String(l.kg), reps: String(l.reps), sets: String(l.sets) });
const number = (s: string) => (/^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN);
const toLift = (d: Draft) => ({ name: d.name, kg: d.kg.trim() ? number(d.kg) : null, reps: number(d.reps), sets: number(d.sets) });

/** What they did and, for weights, how much they lifted. Last time's numbers are filled in already. */
export function TrainSheet({ plan, day, onSave, onDelete, onClose }: { plan: ClientPlan; day: string; onSave: (s: Session) => void; onDelete: (kind: Kind) => void; onClose: () => void }) {
  const saved = plan.sessions.filter((s) => s.day === day);
  const [kind, setKind] = useState<Kind | null>(saved.length === 1 ? saved[0].kind : null);
  const at = saved.find((s) => s.kind === kind);
  const [minutes, setMinutes] = useState(at?.minutes ? String(at.minutes) : '');
  const [lifts, setLifts] = useState<Draft[]>(() => (at?.lifts ?? []).map(toDraft));
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState('');
  const pick = (k: Kind) => {
    const s = saved.find((x) => x.kind === k);
    setKind(k); setWrong('');
    setMinutes(s?.minutes ? String(s.minutes) : '');
    setLifts((s?.lifts ?? []).map(toDraft));
  };
  const has = (n: string) => lifts.some((l) => l.name.toLowerCase() === n.toLowerCase());
  const add = (n: string) => {
    const clean = n.trim().slice(0, 40);
    if (!clean || has(clean) || lifts.length >= MAX_LIFTS) return;
    const last = lastLift(plan.sessions, clean, day);
    setLifts([...lifts, last ? toDraft(last) : { name: clean, kg: '', reps: '10', sets: '3' }]);
    setName('');
  };
  const set = (i: number, k: keyof Draft, v: string) => { setWrong(''); setLifts(lifts.map((l, j) => (j === i ? { ...l, [k]: v } : l))); };
  const before = plan.sessions.findLast((s) => s.kind === 'weights' && s.day < day && s.lifts.length > 0);
  const quick = [...new Set([...liftProgress(plan.sessions).map((l) => l.name), ...COMMON_LIFTS])].filter((n) => !has(n)).slice(0, 8);
  const save = () => {
    if (!kind) return;
    const min = minutes.trim() ? number(minutes) : null;
    if (min !== null && !(Number.isInteger(min) && min >= 1 && min <= 600)) return setWrong('Type the minutes as a whole number, like 45.');
    const done = kind === 'weights' ? toLifts(lifts.map(toLift)) : [];
    if (!done) return setWrong('Check your numbers. Leave kg empty for bodyweight.');
    onSave({ day, kind, minutes: min, lifts: done });
  };
  return (
    <Sheet label="Log my training" onClose={onClose} className={styles.track}>
      <CloseButton onClick={onClose} />
      <div className={styles.trackBody}>
        <p className={styles.eyebrow}>{day === plan.today ? 'Today' : day === plusDays(plan.today, -1) ? 'Yesterday' : dayName(day)}</p>
        <h2>What did you <em>do?</em></h2>
        <div className={styles.places} role="group" aria-label="Kind of training">
          {(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} aria-pressed={k === kind} onClick={() => pick(k)}>{saved.some((s) => s.kind === k) && <Icon name="tick" />}{KINDS[k]}</button>)}
        </div>
        {kind && (
          <div key={kind} className={styles.session}>
            <h3>How long?</h3>
            <div className={styles.minutes}>
              {[20, 30, 45, 60].map((m) => <button key={m} aria-pressed={minutes === String(m)} onClick={() => setMinutes(minutes === String(m) ? '' : String(m))}>{m}</button>)}
              <label><input inputMode="numeric" maxLength={3} aria-label="Minutes" value={minutes} onChange={(e) => { setMinutes(e.target.value); setWrong(''); }} />min</label>
            </div>
            {kind === 'weights' && (
              <>
                <h3>Your exercises</h3>
                {lifts.length > 0 ? (
                  <ul className={styles.lifts}>
                    {lifts.map((l, i) => (
                      <li key={l.name}>
                        <b>{l.name}</b><button aria-label={`Take off ${l.name}`} onClick={() => setLifts(lifts.filter((_, j) => j !== i))}><Icon name="cross" /></button>
                        <div>
                          <label>kg<input inputMode="decimal" maxLength={6} placeholder="–" value={l.kg} onChange={(e) => set(i, 'kg', e.target.value)} /></label>
                          <label>reps<input inputMode="numeric" maxLength={3} value={l.reps} onChange={(e) => set(i, 'reps', e.target.value)} /></label>
                          <label>sets<input inputMode="numeric" maxLength={2} value={l.sets} onChange={(e) => set(i, 'sets', e.target.value)} /></label>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : before && <button className={styles.link} onClick={() => setLifts(before.lifts.map(toDraft))}>Same as {shortDate(before.day)}</button>}
                <div className={styles.quick}>{quick.map((n) => <button key={n} onClick={() => add(n)}><Icon name="plus" />{n}</button>)}</div>
                <form className={styles.ask} onSubmit={(e) => { e.preventDefault(); add(name); }}>
                  <div><input aria-label="Another exercise" placeholder="Another exercise" maxLength={40} value={name} enterKeyHint="done" autoComplete="off" onChange={(e) => setName(e.target.value)} /><button aria-label="Add exercise" disabled={!name.trim()}><Icon name="plus" /></button></div>
                </form>
              </>
            )}
            {at && <button className={styles.link} onClick={() => onDelete(at.kind)}>Delete this session</button>}
          </div>
        )}
        {wrong && <p className={styles.note} role="alert">{wrong}</p>}
      </div>
      <footer className={styles.trackFoot}><button className={styles.save} disabled={!kind} onClick={save}>Save my training</button></footer>
    </Sheet>
  );
}
