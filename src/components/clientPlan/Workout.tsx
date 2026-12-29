import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { EXERCISES, exercise, isTimed, READY_SESSIONS } from '@/lib/clientPlan/exercises';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import {
  EFFORT, hasKm, KINDS, kgMoved, lastLift, liftProgress, liftText, MAX_LIFTS, MAX_ROUTINES, MAX_SETS, NAME_MAX, newBests, NO_DETAILS, NOTE_LEN, same, sessionName, setCount, setText, toDetails, toLifts, TRAIN_BACK,
  type Effort, type Kind, type Lift, type Session,
} from '@/lib/clientPlan/training';
import { dayName, plusDays, shortDate } from '@/lib/clientPlan/week';
import { openBell, ring } from './bell';
import { clock } from './CookMode';
import { keep, readKept, useAwake, useKept, workoutKey } from './onPhone';
import { CloseButton, Icon, num, Sheet } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

type DraftSet = { kg: string; reps: string; done: boolean };
type DraftLift = { name: string; sets: DraftSet[] };
/** A workout on the go. Kept on the phone, so closing the page or losing signal in the gym never loses it. */
type Draft = { day: string; kind: Kind; /** changing one that was saved before */ saved: boolean; startedAt: number | null; title: string; minutes: string; km: string; effort: Effort | null; note: string; lifts: DraftLift[] };

const blank = (n: number): DraftSet[] => Array.from({ length: n }, () => ({ kg: '', reps: '', done: false }));
const number = (s: string) => (/^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN);
const filled = (s: DraftSet) => !!(s.kg.trim() || s.reps.trim());
const toSet = (s: DraftSet) => ({ kg: s.kg.trim() ? number(s.kg) : null, reps: number(s.reps) });
const typed = (lifts: DraftLift[]) => lifts.map((l) => ({ name: l.name, sets: l.sets.filter(filled).map(toSet) })).filter((l) => l.sets.length);
const fromSaved = (s: Session): Draft => ({
  day: s.day, kind: s.kind, saved: true, startedAt: null, title: s.title ?? '', minutes: s.minutes ? String(s.minutes) : '', km: s.km ? String(s.km) : '', effort: s.effort, note: s.note ?? '',
  lifts: s.lifts.map((l) => ({ name: l.name, sets: l.sets.map((x) => ({ kg: x.kg === null ? '' : String(x.kg), reps: String(x.reps), done: true })) })),
});
const dayText = (day: string, today: string) => (day === today ? 'Today' : day === plusDays(today, -1) ? 'Yesterday' : `${dayName(day)} ${shortDate(day)}`);
const REST = [0, 60, 90, 120, 180];

/** Minutes since it started, ticking. */
function Elapsed({ from }: { from: number }) {
  const [now, setNow] = useState(from);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, now - from);
  return <span className={styles.elapsed}>{s >= 3_600_000 ? `${Math.floor(s / 3_600_000)}:` : ''}{clock(s % 3_600_000)}</span>;
}

/** Counts down between sets. */
function Rest({ until, onMore, onSkip }: { until: number; onMore: (s: number) => void; onSkip: () => void }) {
  const [now, setNow] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  useEffect(() => {
    const wait = until - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(ring, wait);
    return () => clearTimeout(t);
  }, [until]);
  const over = now > 0 && now >= until;
  return (
    <div className={styles.rest} data-over={over} role="timer">
      <p><b>{over ? 'Go' : clock(until - (now || until))}</b>{over ? 'Next set when you’re ready' : 'Rest'}</p>
      {!over && <button onClick={() => onMore(30)}>+30 sec</button>}
      <button onClick={onSkip}>{over ? 'OK' : 'Skip'}</button>
    </div>
  );
}

/** Pick from the list, search it, or type your own. */
function Picker({ plan, taken, onAdd, onClose }: { plan: ClientPlan; taken: string[]; onAdd: (names: string[]) => void; onClose: () => void }) {
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const room = MAX_LIFTS - taken.length;
  const q = find.trim().toLowerCase();
  const mine = liftProgress(plan.sessions).map((l) => l.name);
  const groups = [{ group: 'You’ve done before', list: mine }, ...EXERCISES.map((g) => ({ group: g.group, list: g.list.map((e) => e.name).filter((n) => !mine.some((m) => same(m, n))) }))]
    .map((g) => ({ ...g, list: g.list.filter((n) => !taken.some((t) => same(t, n)) && n.toLowerCase().includes(q)) })).filter((g) => g.list.length);
  const own = find.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  const canOwn = own.length > 1 && ![...mine, ...taken, ...picked].some((n) => same(n, own)) && !exercise(own);
  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < room ? [...p, n] : p));
  return (
    <>
      <div className={styles.trackBody}>
        <button className={styles.back} onClick={onClose}><Icon name="left" />Back</button>
        <h2>Add <em>exercises</em></h2>
        <form className={styles.ask} onSubmit={(e) => { e.preventDefault(); if (canOwn) { toggle(own); setFind(''); } }}>
          <div><input aria-label="Find an exercise" placeholder="Search, or type your own" maxLength={NAME_MAX} value={find} enterKeyHint="done" autoComplete="off" onChange={(e) => setFind(e.target.value)} /></div>
        </form>
        {canOwn && <div className={styles.quick}><button onClick={() => { toggle(own); setFind(''); }}><Icon name="plus" />Add “{own}”</button></div>}
        {picked.filter((n) => !groups.some((g) => g.list.includes(n))).length > 0 && <div className={styles.quick} data-picked>{picked.filter((n) => !groups.some((g) => g.list.includes(n))).map((n) => <button key={n} aria-pressed onClick={() => toggle(n)}><Icon name="tick" />{n}</button>)}</div>}
        {groups.map((g) => (
          <section key={g.group}>
            <h3>{g.group}</h3>
            <ul className={styles.exercises}>
              {g.list.map((n) => (
                <li key={n}><button role="checkbox" aria-checked={picked.includes(n)} onClick={() => toggle(n)}><span><b>{n}</b>{exercise(n) && <small>{exercise(n)!.how}</small>}</span><i><Icon name={picked.includes(n) ? 'tick' : 'plus'} /></i></button></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <footer className={styles.trackFoot}><button className={styles.save} disabled={!picked.length} onClick={() => onAdd(picked)}>{picked.length > 1 ? `Add ${picked.length} exercises` : 'Add it'}</button></footer>
    </>
  );
}

/** Choose a workout, log every set as it's done, and see how it went. Nothing is ever counted that they didn't type. */
export default function Workout({ plan, act, day, kind: asked, onClose }: { plan: ClientPlan; act: PlanActions; day: string; /** open this saved one to change it */ kind?: Kind; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(() => {
    const saved = asked && plan.sessions.find((s) => s.day === day && s.kind === asked);
    if (saved) return fromSaved(saved);
    try { return JSON.parse(readKept(workoutKey()) ?? 'null') as Draft | null; } catch { return null; }
  });
  const [date, setDate] = useState(day);
  const [kind, setKind] = useState<Kind>('weights');
  const [picking, setPicking] = useState(false);
  const [rest, setRest] = useState<number | null>(null);
  const [wrong, setWrong] = useState('');
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState<{ session: Session; bests: ReturnType<typeof newBests> } | null>(null);
  const [restKept, setRestKept] = useKept('plan-rest');
  const restFor = restKept === null ? 90 : Number(restKept);
  const body = useRef<HTMLDivElement>(null);
  useAwake();

  // Every change is kept right away. Changing an old session isn't: closing it leaves the saved one as it was.
  const edit = (next: Draft | null) => { setWrong(''); setDraft(next); if (!next || !next.saved) keep(workoutKey(), next && JSON.stringify(next)); };
  const patch = (p: Partial<Draft>) => edit({ ...draft!, ...p });
  const setLift = (i: number, sets: DraftSet[]) => patch({ lifts: draft!.lifts.map((l, j) => (j === i ? { ...l, sets } : l)) });
  const setSet = (i: number, n: number, p: Partial<DraftSet>) => setLift(i, draft!.lifts[i].sets.map((s, j) => (j === n ? { ...s, ...p } : s)));
  // As many empty rows as last time. They fill them in.
  const rows = (name: string) => ({ name, sets: blank(Math.min(6, lastLift(plan.sessions, name, date)?.sets.length ?? 3)) });
  const start = (k: Kind, title = '', names: string[] = []) => {
    const saved = plan.sessions.find((s) => s.day === date && s.kind === k);
    // One of each kind a day: more of the same goes into the one that's there.
    const base: Draft = saved ? fromSaved(saved) : { day: date, kind: k, saved: false, startedAt: k === 'weights' && date === plan.today ? Date.now() : null, title, minutes: '', km: '', effort: null, note: '', lifts: [] };
    edit({ ...base, lifts: [...base.lifts, ...names.filter((n) => !base.lifts.some((l) => same(l.name, n))).map(rows)] });
    if (k === 'weights' && !names.length && !saved) setPicking(true);
    body.current?.scrollTo(0, 0);
  };
  const tick = (i: number, n: number, e: React.MouseEvent<HTMLButtonElement>) => {
    const s = draft!.lifts[i].sets[n];
    if (s.done) return setSet(i, n, { done: false });
    if (!toLifts([{ name: 'x', sets: [toSet(s)] }])) {
      setWrong(isTimed(draft!.lifts[i].name) ? 'Type the seconds first.' : 'Type your reps first. Leave kg empty for bodyweight.');
      e.currentTarget.parentElement!.querySelector<HTMLInputElement>('input[data-reps]')?.focus();
      return;
    }
    setSet(i, n, { done: true });
    if (restFor && !draft!.saved) { openBell(); setRest(Date.now() + restFor * 1000); }
  };
  const finish = () => {
    if (!draft) return;
    const min = draft.minutes.trim() ? number(draft.minutes) : null;
    if (min !== null && !(Number.isInteger(min) && min >= 1 && min <= 600)) return setWrong('Type the minutes as a whole number, like 45.');
    const lifts: Lift[] | null = draft.kind === 'weights' ? toLifts(typed(draft.lifts)) : [];
    if (!lifts) return setWrong('Check your numbers. Every set needs its reps. Leave kg empty for bodyweight.');
    const details = toDetails({ title: draft.title, km: hasKm(draft.kind) && draft.km.trim() ? number(draft.km) : null, effort: draft.effort, note: draft.note });
    if (!details) return setWrong('Type the distance like 5.2.');
    if (draft.kind === 'weights' && !lifts.length && min === null) return setWrong('Fill in at least one set, or how long you trained.');
    const session: Session = { ...NO_DETAILS, ...details, day: draft.day, kind: draft.kind, minutes: min, lifts };
    const bests = newBests(plan.sessions, session);
    // If it can't be saved, the workout comes back as it was.
    const copy = JSON.stringify({ ...draft, saved: false });
    act.trained(session, () => keep(workoutKey(), copy));
    if (!draft.saved) keep(workoutKey(), null);
    setRest(null);
    if (draft.saved) return onClose();
    setDone({ session, bests });
  };

  const sheet = (children: React.ReactNode) => <Sheet label="My training" onClose={onClose} className={`${styles.track} ${styles.workout}`}><CloseButton onClick={onClose} />{children}</Sheet>;

  // ── how it went ───────────────────────────────────────────────────────────
  if (done) {
    const { session: s, bests } = done;
    const moved = kgMoved(s.lifts);
    const stats = [s.minutes !== null && [num(s.minutes), 'minutes'], s.lifts.length > 0 && [num(setCount(s.lifts)), 'sets'], moved > 0 && [num(moved), 'kg lifted'], s.km !== null && [String(s.km), 'km']].filter((x) => !!x) as string[][];
    const names = s.lifts.map((l) => l.name);
    const kept = plan.routines.some((r) => r.lifts.length === names.length && r.lifts.every((l) => names.some((n) => same(n, l))));
    const name = s.title ?? `Workout ${plan.routines.length + 1}`;
    return sheet(
      <>
        <div className={`${styles.trackBody} ${styles.wellDone}`}>
          <Image src={bests.length ? '/vitto/trophy.webp' : '/vitto/day-charged.webp'} alt="" width={150} height={150} />
          <h2>{bests.length ? <>New best. <em>Well done.</em></> : <>That’s done. <em>Well done.</em></>}</h2>
          {stats.length > 0 && <dl className={styles.numbers}>{stats.map(([v, l]) => <div key={l}><dd>{v}</dd><dt>{l}</dt></div>)}</dl>}
          {bests.length > 0 && <ul className={styles.bests}>{bests.map((b) => <li key={b.name}><span>{b.name}</span><b>{setText(b.name, b.set)}</b></li>)}</ul>}
          {names.length > 0 && !kept && plan.routines.length < MAX_ROUTINES && <button className={styles.addOne} onClick={() => act.routines([...plan.routines.filter((r) => !same(r.name, name)), { name, lifts: names }])}><Icon name="heart" />Save as “{name}” to do again</button>}
          {kept && <p className={styles.note}>It’s in your workouts, ready for next time.</p>}
        </div>
        <footer className={styles.trackFoot}><button className={styles.save} onClick={onClose}>Done</button></footer>
      </>,
    );
  }

  // ── choosing ──────────────────────────────────────────────────────────────
  if (!draft) {
    const there = plan.sessions.filter((s) => s.day === date);
    const again = plan.sessions.toReversed().filter((s) => s.kind === 'weights' && s.lifts.length > 0)
      .filter((s, i, all) => all.findIndex((x) => sessionName(x) === sessionName(s) && x.lifts.map((l) => l.name).join() === s.lifts.map((l) => l.name).join()) === i).slice(0, 3);
    const Row = ({ title, about, onPick, onDrop }: { title: string; about: string; onPick: () => void; onDrop?: () => void }) => (
      <li><button onClick={onPick}><span><b>{title}</b><small>{about}</small></span><Icon name="arrow" /></button>{onDrop && <button aria-label={`Take off ${title}`} onClick={onDrop}><Icon name="cross" /></button>}</li>
    );
    return sheet(
      <div className={styles.trackBody} ref={body}>
        <p className={styles.eyebrow}>Training</p>
        <h2>What are you <em>doing?</em></h2>
        <label className={styles.when}><span>{dayText(date, plan.today)}</span><input type="date" aria-label="Day" value={date} max={plan.today} min={plusDays(plan.today, -TRAIN_BACK)} onChange={(e) => { const v = e.target.value; if (v && v <= plan.today && v >= plusDays(plan.today, -TRAIN_BACK)) setDate(v); }} /><i>Change day</i></label>
        {there.length > 0 && <ul className={styles.pickList}>{there.map((s) => <Row key={s.kind} title={sessionName(s)} about="Logged. Tap to change it." onPick={() => edit(fromSaved(s))} />)}</ul>}
        <div className={styles.places} role="group" aria-label="Kind of training">
          {(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} aria-pressed={k === kind} onClick={() => { setKind(k); if (k !== 'weights') start(k); }}>{KINDS[k]}</button>)}
        </div>
        <button className={styles.addOne} onClick={() => start('weights')}><Icon name="plus" />Start an empty workout</button>
        {again.length > 0 && <><h3>Do one again</h3><ul className={styles.pickList}>{again.map((s) => <Row key={`${s.day}`} title={sessionName(s) === 'Weights' ? s.lifts.slice(0, 2).map((l) => l.name).join(' and ') : sessionName(s)} about={`${s.lifts.length} ${s.lifts.length === 1 ? 'exercise' : 'exercises'}, last on ${shortDate(s.day)}`} onPick={() => start('weights', s.title ?? '', s.lifts.map((l) => l.name))} />)}</ul></>}
        {plan.routines.length > 0 && <><h3>My workouts</h3><ul className={styles.pickList}>{plan.routines.map((r) => <Row key={r.name} title={r.name} about={r.lifts.join(', ')} onPick={() => start('weights', r.name, r.lifts)} onDrop={() => act.routines(plan.routines.filter((x) => x !== r))} />)}</ul></>}
        <h3>Ready-made sessions</h3>
        <ul className={styles.pickList}>{READY_SESSIONS.map((r) => <Row key={r.name} title={r.name} about={`${r.about}. ${r.lifts.length} exercises.`} onPick={() => start('weights', r.name, r.lifts)} />)}</ul>
        <p className={styles.note}>Swap or take off any exercise. Pick a weight you can control, and ask your coach if you’re not sure or something hurts.</p>
      </div>,
    );
  }

  if (picking) return sheet(<Picker plan={plan} taken={draft.lifts.map((l) => l.name)} onClose={() => setPicking(false)} onAdd={(names) => { patch({ lifts: [...draft.lifts, ...names.map(rows)] }); setPicking(false); }} />);

  // ── logging ───────────────────────────────────────────────────────────────
  const lifting = draft.kind === 'weights';
  const sets = typed(draft.lifts).reduce((n, l) => n + l.sets.length, 0);
  const past = draft.startedAt ? Math.round((Date.now() - draft.startedAt) / 60_000) : 0; // eslint-disable-line react-hooks/purity -- only offered as a button, read again on every tap
  return sheet(
    <>
      <div className={styles.trackBody} ref={body}>
        <p className={styles.eyebrow}>{dayText(draft.day, plan.today)}{!draft.saved && draft.startedAt && <Elapsed from={draft.startedAt} />}</p>
        <input className={styles.titleInput} aria-label="Name of this workout" placeholder={KINDS[draft.kind]} maxLength={NAME_MAX} value={draft.title} onChange={(e) => patch({ title: e.target.value })} />
        {lifting && (
          <>
            {draft.lifts.map((l, i) => {
              const last = lastLift(plan.sessions, l.name, draft.day);
              const timed = isTimed(l.name);
              return (
                <section key={l.name} className={styles.lift} aria-label={l.name}>
                  <header><h3>{l.name}</h3><button aria-label={`Take off ${l.name}`} onClick={() => patch({ lifts: draft.lifts.filter((_, j) => j !== i) })}><Icon name="cross" /></button></header>
                  {exercise(l.name) && !last && <p>{exercise(l.name)!.how}</p>}
                  <div className={styles.setHead} aria-hidden><span>Set</span><span>Last time</span><span>kg</span><span>{timed ? 'sec' : 'reps'}</span><span /></div>
                  {l.sets.map((s, n) => {
                    const before = last?.sets[n];
                    return (
                      <div key={n} className={styles.set} data-done={s.done}>
                        <b>{n + 1}</b>
                        {before ? <button aria-label={`Use last time: ${setText(l.name, before)}`} onClick={() => setSet(i, n, { kg: before.kg === null ? '' : String(before.kg), reps: String(before.reps) })}>{before.kg === null ? before.reps : `${before.kg} × ${before.reps}`}</button> : <span>–</span>}
                        <input aria-label={`${l.name}, set ${n + 1}, kg`} inputMode="decimal" maxLength={6} autoComplete="off" value={s.kg} onFocus={(e) => e.target.select()} onChange={(e) => setSet(i, n, { kg: e.target.value })} />
                        <input data-reps aria-label={`${l.name}, set ${n + 1}, ${timed ? 'seconds' : 'reps'}`} inputMode="numeric" maxLength={3} autoComplete="off" value={s.reps} onFocus={(e) => e.target.select()} onChange={(e) => setSet(i, n, { reps: e.target.value })} />
                        <button className={styles.setTick} role="checkbox" aria-checked={s.done} aria-label={`Set ${n + 1} done`} onClick={(e) => tick(i, n, e)}><Icon name="tick" /></button>
                      </div>
                    );
                  })}
                  <footer>
                    <button disabled={l.sets.length >= MAX_SETS} onClick={() => setLift(i, [...l.sets, ...blank(1)])}><Icon name="plus" />Add a set</button>
                    {l.sets.length > 1 && <button onClick={() => setLift(i, l.sets.slice(0, -1))}>Remove the last</button>}
                  </footer>
                </section>
              );
            })}
            {draft.lifts.length < MAX_LIFTS && <button className={styles.addOne} onClick={() => setPicking(true)}><Icon name="plus" />Add exercises</button>}
            {draft.lifts.length > 0 && <p className={styles.note}>Only sets you fill in are counted. Tap last time’s numbers to use them again. Leave kg empty for bodyweight.</p>}
          </>
        )}
        <h3>How long?</h3>
        <div className={styles.minutes}>
          {[20, 30, 45, 60].map((m) => <button key={m} aria-pressed={draft.minutes === String(m)} onClick={() => patch({ minutes: draft.minutes === String(m) ? '' : String(m) })}>{m}</button>)}
          <label><input inputMode="numeric" maxLength={3} aria-label="Minutes" value={draft.minutes} onFocus={(e) => e.target.select()} onChange={(e) => patch({ minutes: e.target.value })} />min</label>
        </div>
        {!draft.saved && past >= 3 && past <= 300 && draft.minutes !== String(past) && <button className={styles.link} onClick={() => patch({ minutes: String(past) })}>Use the clock: {past} min</button>}
        {hasKm(draft.kind) && <><h3>How far?</h3><label className={styles.km}><input inputMode="decimal" maxLength={6} aria-label="Distance in km" placeholder="–" value={draft.km} onFocus={(e) => e.target.select()} onChange={(e) => patch({ km: e.target.value })} />km</label></>}
        <h3>How did it feel?</h3>
        <div className={styles.places} role="group" aria-label="How it felt">{(Object.keys(EFFORT) as Effort[]).map((k) => <button key={k} aria-pressed={draft.effort === k} onClick={() => patch({ effort: draft.effort === k ? null : k })}>{EFFORT[k]}</button>)}</div>
        <label className={styles.jot}>Notes<textarea rows={2} maxLength={NOTE_LEN} placeholder="Anything to remember. Your coach can read it too." value={draft.note} onChange={(e) => patch({ note: e.target.value })} /></label>
        {lifting && !draft.saved && (
          <label className={styles.restPick}>Rest timer<select value={restFor} onChange={(e) => { setRestKept(e.target.value); if (e.target.value === '0') setRest(null); }}>{REST.map((r) => <option key={r} value={r}>{r ? (r % 60 ? `${Math.floor(r / 60) ? `${Math.floor(r / 60)} min ` : ''}${r % 60} sec` : `${r / 60} min`) : 'Off'}</option>)}</select></label>
        )}
        <p className={styles.fix}>
          {sure ? <><button className={styles.link} onClick={() => { if (draft.saved) { act.untrained(draft.day, draft.kind); onClose(); } else { setRest(null); setSure(false); edit(null); } }}>Yes, delete it</button><button className={styles.link} onClick={() => setSure(false)}>Keep it</button></>
            : <button className={styles.link} onClick={() => setSure(true)}>{draft.saved ? 'Delete this session' : 'Throw this away'}</button>}
        </p>
      </div>
      {rest !== null && <Rest key={rest} until={rest} onMore={(s) => setRest(rest + s * 1000)} onSkip={() => setRest(null)} />}
      {wrong && <p className={styles.wrong} role="alert">{wrong}</p>}
      <footer className={styles.trackFoot}>
        {lifting && <p><b>{sets}</b>{sets === 1 ? 'set' : 'sets'}</p>}
        <button className={styles.save} onClick={finish}>{draft.saved ? 'Save changes' : lifting ? 'Finish workout' : 'Save my training'}</button>
      </footer>
    </>,
  );
}

/** One exercise over time. */
export function LiftSheet({ plan, name, chart, onClose }: { plan: ClientPlan; name: string; chart: (points: { day: string; n: number }[], unit: string) => React.ReactNode; onClose: () => void }) {
  const story = liftProgress(plan.sessions).find((l) => same(l.name, name));
  if (!story) return null;
  const weighted = story.days.filter((d) => d.top.kg !== null);
  const points = weighted.length > 1 ? weighted.map((d) => ({ day: d.day, n: d.top.kg! })) : story.days.map((d) => ({ day: d.day, n: d.top.reps }));
  return (
    <Sheet label={story.name} onClose={onClose} className={styles.track}>
      <CloseButton onClick={onClose} />
      <div className={styles.trackBody}>
        <p className={styles.eyebrow}>Your progress</p>
        <h2>{story.name}</h2>
        <dl className={styles.numbers} data-long><div><dd>{setText(story.name, story.best)}</dd><dt>your best</dt></div><div><dd>{story.times}</dd><dt>{story.times === 1 ? 'time' : 'times'}</dt></div></dl>
        {points.length > 1 && <><h3>{weighted.length > 1 ? 'Heaviest set each time' : isTimed(story.name) ? 'Longest hold each time' : 'Most reps each time'}</h3>{chart(points, weighted.length > 1 ? 'kg' : isTimed(story.name) ? 'sec' : 'reps')}</>}
        {exercise(story.name) && <p className={styles.hint}>{exercise(story.name)!.how}</p>}
        <h3>Every time</h3>
        <ul className={styles.sessions}>{story.days.toReversed().map((d) => <li key={d.day}><div><b>{shortDate(d.day)}</b></div><p>{liftText({ name: story.name, sets: d.sets })}</p></li>)}</ul>
      </div>
    </Sheet>
  );
}
