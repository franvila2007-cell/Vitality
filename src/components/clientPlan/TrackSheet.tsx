import { useState } from 'react';
import { OTHER_LABEL, OTHER_SIZES, type Sized } from '@/lib/clientPlan/charge';
import { hadOf, LABEL_MAX, MAX_ITEMS, READ_MAX, type HadItem } from '@/lib/clientPlan/log';
import { CloseButton, Icon, num, Sheet } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

const PORTIONS = [0.5, 1, 1.5, 2, 3];
type Row = { base: HadItem; times: number };
const scaled = ({ base, times }: Row): HadItem => {
  if (times === 1) return base;
  const x = (n: number | null) => (n === null ? null : Math.round(n * times));
  return { label: `${base.label} ×${times}`, kcal: Math.round(base.kcal * times), protein: x(base.protein), carbs: x(base.carbs), fat: x(base.fat) };
};

/** Their own numbers, straight from the packet or an app. Only the calories are needed. */
type Own = { name: string; kcal: string; protein: string; carbs: string; fat: string; /** the row being changed, or null for a new one */ row: number | null };
const EMPTY: Own = { name: '', kcal: '', protein: '', carbs: '', fat: '', row: null };
const MACROS = [['protein', 'Protein', 500], ['carbs', 'Carbs', 1000], ['fat', 'Fat', 500]] as const;
/** Null when it can't be right; undefined when it was left empty. */
const wholeOf = (v: string, max: number) => { const t = v.trim().replace(',', '.'); if (!t) return undefined; return /^\d{1,4}(\.\d+)?$/.test(t) && Number(t) <= max ? Math.round(Number(t)) : null; };
const ownItem = (o: Own): HadItem | null => {
  const kcal = wholeOf(o.kcal, 5000);
  const [protein, carbs, fat] = MACROS.map(([k, , max]) => wholeOf(o[k], max));
  if (typeof kcal !== 'number' || [protein, carbs, fat].includes(null)) return null;
  return { label: o.name.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX) || 'My own food', kcal, protein: protein ?? null, carbs: carbs ?? null, fat: fat ?? null };
};

/** What they really had: type it, check it, log it. For a meal, how big it was is enough too. */
export default function TrackSheet({ eyebrow, title, start, usuals, read, sizes, onSave, onClose }: {
  eyebrow: string; title: React.ReactNode; start: HadItem[]; usuals: HadItem[]; read: PlanActions['read'];
  /** The quick way, for a planned meal */
  sizes?: { current: Sized | null; onPick: (s: Sized) => void };
  onSave: (items: HadItem[]) => void; onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => start.map((base) => ({ base, times: 1 })));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState('');
  const [mode, setMode] = useState<'say' | 'own'>('say');
  const [own, setOwn] = useState<Own>(EMPTY);
  const items = rows.map(scaled);
  const total = hadOf(items);
  const add = (more: HadItem[]) => setRows((r) => [...r, ...more.map((base) => ({ base, times: 1 }))].slice(0, MAX_ITEMS));

  const work = async () => {
    const what = text.trim();
    if (what.length < 2 || busy) return;
    setBusy(true); setSay('');
    const r = await read(what);
    setBusy(false);
    if (!r) return setSay('That didn’t work. Check your connection and try again.');
    add(r.items);
    setText('');
    if (r.missing.length) {
      setOwn({ ...EMPTY, name: r.missing.join(', ') });
      setMode('own');
      setSay(`We couldn’t work out “${r.missing.join(', ')}”. If you know the calories, type them here.`);
    }
  };
  const mine = ownItem(own);
  const addOwn = () => {
    if (!mine) return;
    if (own.row === null) add([mine]); else setRows((r) => r.map((x, i) => (i === own.row ? { base: mine, times: 1 } : x)));
    setOwn(EMPTY); setSay('');
  };
  const change = (i: number) => {
    const t = (n: number | null) => (n === null ? '' : String(n));
    const x = items[i];
    setOwn({ name: x.label, kcal: String(x.kcal), protein: t(x.protein), carbs: t(x.carbs), fat: t(x.fat), row: i });
    setMode('own'); setSay('');
  };
  const step = (i: number, by: number) => setRows((r) => r.map((x, j) => (j === i ? { ...x, times: PORTIONS[Math.max(0, Math.min(PORTIONS.length - 1, PORTIONS.indexOf(x.times) + by))] } : x)));

  // Something typed but not on the list yet: the one button adds it first.
  const waiting = mode === 'own' ? own.row !== null || !!(own.name + own.kcal + own.protein + own.carbs + own.fat).trim() : text.trim().length >= 2;

  return (
    <Sheet label={eyebrow} onClose={onClose} className={styles.track}>
      <CloseButton onClick={onClose} />
      <div className={styles.trackBody}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h2>{title}</h2>
        <div className={styles.choose} role="group" aria-label="How to add it">
          <button aria-pressed={mode === 'say'} onClick={() => { setMode('say'); setOwn(EMPTY); setSay(''); }}>Say what it was</button>
          <button aria-pressed={mode === 'own'} onClick={() => { setMode('own'); setSay(''); }}>Type the calories</button>
        </div>
        {mode === 'say' ? (
          <>
            <form className={styles.ask} onSubmit={(e) => { e.preventDefault(); work(); }}>
              <label htmlFor="had">What did you have?</label>
              <div>
                <input id="had" value={text} maxLength={READ_MAX} placeholder="Chicken wrap and chips" enterKeyHint="done" autoComplete="off" onChange={(e) => setText(e.target.value)} />
                <button disabled={busy || text.trim().length < 2} aria-label="Add">{busy ? <i className={styles.dots} /> : <Icon name="plus" />}</button>
              </div>
            </form>
            <p className={styles.note} role="status">{busy ? 'Working out the calories…' : say || 'Add how much if you know it, like “200 g rice” or “2 slices of pizza”.'}</p>
          </>
        ) : (
          <form id="own" className={styles.own} onSubmit={(e) => { e.preventDefault(); addOwn(); }}>
            <label data-wide>Food<input value={own.name} maxLength={LABEL_MAX} placeholder="Protein bar" autoComplete="off" onChange={(e) => setOwn({ ...own, name: e.target.value })} /></label>
            <label data-main>Calories<span><input inputMode="numeric" value={own.kcal} onFocus={(e) => e.target.select()} maxLength={4} placeholder="0" autoComplete="off" onChange={(e) => setOwn({ ...own, kcal: e.target.value })} /><i>kcal</i></span></label>
            {MACROS.map(([k, l]) => <label key={k}>{l}<span><input inputMode="decimal" value={own[k]} onFocus={(e) => e.target.select()} maxLength={5} placeholder="–" autoComplete="off" onChange={(e) => setOwn({ ...own, [k]: e.target.value })} /><i>g</i></span></label>)}
            <p className={styles.note} role="status">{say || 'Only the calories are needed. Leave the rest empty if you don’t know them.'}</p>
          </form>
        )}

        {rows.length > 0 && (
          <ul className={styles.plateList}>
            {rows.map((r, i) => (
              <li key={i}>
                <button className={styles.rowText} aria-label={`Change the numbers of ${r.base.label}`} onClick={() => change(i)}><b>{r.base.label}</b><span>{num(items[i].kcal)} kcal{items[i].protein !== null && `, ${items[i].protein} g protein`} <u>Edit</u></span></button>
                <div role="group" aria-label={`How much ${r.base.label}`}>
                  <button aria-label="Less" disabled={r.times === PORTIONS[0]} onClick={() => step(i, -1)}>−</button>
                  <output>×{r.times}</output>
                  <button aria-label="More" disabled={r.times === PORTIONS.at(-1)} onClick={() => step(i, 1)}>+</button>
                </div>
                <button aria-label={`Take off ${r.base.label}`} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setOwn(EMPTY); }}><Icon name="cross" /></button>
              </li>
            ))}
          </ul>
        )}

        {usuals.length > 0 && (
          <div className={styles.usuals}>
            <h3>Had before</h3>
            <div>{usuals.map((u) => <button key={u.label} onClick={() => add([u])}><Icon name="plus" />{u.label}</button>)}</div>
          </div>
        )}
        {sizes && !rows.length && (
          <div className={styles.sizes}>
            <h3>In a hurry?</h3>
            <p>Compared to the meal we planned, it was:</p>
            <div>{OTHER_SIZES.map((s) => <button key={s} aria-pressed={sizes.current === s} onClick={() => sizes.onPick(s)}>{OTHER_LABEL[s]}</button>)}</div>
          </div>
        )}
      </div>
      <footer className={styles.trackFoot}>
        <p><b>{num(total.kcal)} kcal</b>rough guess</p>
        {/* Something typed but not added yet is worked out first, so nothing is missed. */}
        {waiting && mode === 'own'
          ? <button className={styles.save} form="own" disabled={!mine}>{own.row === null ? 'Add it' : 'Save the change'}</button>
          : <button className={styles.save} disabled={busy || (!rows.length && !start.length && !waiting)} onClick={() => (waiting ? work() : onSave(items))}>{waiting ? 'Add it' : rows.length || !start.length ? 'Log it' : 'Clear it'}</button>}
      </footer>
    </Sheet>
  );
}
