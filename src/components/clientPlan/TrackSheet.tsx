import { useState } from 'react';
import { OTHER_LABEL, OTHER_SIZES, type Sized } from '@/lib/clientPlan/charge';
import { hadOf, MAX_ITEMS, READ_MAX, type HadItem } from '@/lib/clientPlan/log';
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
  const [own, setOwn] = useState<{ name: string; kcal: string } | null>(null);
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
      setOwn({ name: r.missing.join(', '), kcal: '' });
      setSay(`We couldn’t work out “${r.missing.join(', ')}”. If you know the calories, type them below.`);
    }
  };
  const ownKcal = Number(own?.kcal);
  const ownOk = !!own?.name.trim() && /^\d{1,4}$/.test(own.kcal.trim()) && ownKcal <= 5000;
  const step = (i: number, by: number) => setRows((r) => r.map((x, j) => (j === i ? { ...x, times: PORTIONS[Math.max(0, Math.min(PORTIONS.length - 1, PORTIONS.indexOf(x.times) + by))] } : x)));

  return (
    <Sheet label={eyebrow} onClose={onClose} className={styles.track}>
      <CloseButton onClick={onClose} />
      <div className={styles.trackBody}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h2>{title}</h2>
        <form className={styles.ask} onSubmit={(e) => { e.preventDefault(); work(); }}>
          <label htmlFor="had">What did you have?</label>
          <div>
            <input id="had" value={text} maxLength={READ_MAX} placeholder="Chicken wrap and chips" enterKeyHint="done" autoComplete="off" onChange={(e) => setText(e.target.value)} />
            <button disabled={busy || text.trim().length < 2} aria-label="Add">{busy ? <i className={styles.dots} /> : <Icon name="plus" />}</button>
          </div>
        </form>
        <p className={styles.note} role="status">{busy ? 'Working out the calories…' : say || 'Add how much if you know it, like “200 g rice” or “2 slices of pizza”.'}</p>

        {own ? (
          <form className={styles.ownKcal} onSubmit={(e) => { e.preventDefault(); if (!ownOk) return; add([{ label: own.name.trim().slice(0, 80), kcal: ownKcal, protein: null, carbs: null, fat: null }]); setOwn(null); setSay(''); }}>
            <label>Food<input value={own.name} maxLength={80} onChange={(e) => setOwn({ ...own, name: e.target.value })} /></label>
            <label>kcal<input inputMode="numeric" value={own.kcal} maxLength={4} onChange={(e) => setOwn({ ...own, kcal: e.target.value })} /></label>
            <button disabled={!ownOk}>Add</button>
          </form>
        ) : <button className={styles.link} onClick={() => setOwn({ name: '', kcal: '' })}>I know the calories</button>}

        {rows.length > 0 && (
          <ul className={styles.plateList}>
            {rows.map((r, i) => (
              <li key={i}>
                <div><b>{r.base.label}</b><span>{num(items[i].kcal)} kcal{items[i].protein !== null && `, ${items[i].protein} g protein`}</span></div>
                <div role="group" aria-label={`How much ${r.base.label}`}>
                  <button aria-label="Less" disabled={r.times === PORTIONS[0]} onClick={() => step(i, -1)}>−</button>
                  <output>×{r.times}</output>
                  <button aria-label="More" disabled={r.times === PORTIONS.at(-1)} onClick={() => step(i, 1)}>+</button>
                </div>
                <button aria-label={`Take off ${r.base.label}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Icon name="cross" /></button>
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
        <button className={styles.save} disabled={busy || (!rows.length && !start.length && text.trim().length < 2)} onClick={() => (text.trim().length >= 2 ? work() : onSave(items))}>{text.trim().length >= 2 ? 'Add it' : rows.length || !start.length ? 'Log it' : 'Clear it'}</button>
      </footer>
    </Sheet>
  );
}
