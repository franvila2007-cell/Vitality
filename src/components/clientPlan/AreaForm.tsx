import { useState } from 'react';
import { EURO, LEVELS, type Level } from '@/lib/clientPlan/budget';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { nearestTown, type Point } from '@/lib/shops/near';
import { TOWNS } from '@/lib/shops/towns';
import { Icon } from './parts';
import styles from './plan.module.css';

export type Area = ClientPlan['area'];
const ABOUT: Record<Level, string> = { low: 'Great food, small bill', medium: 'A bit of everything', high: 'Happy to spend more', any: 'Whatever tastes best' };

/** Two questions: where they live and what they like to spend on food. */
export default function AreaForm({ area, button, onSave }: { area: Area; button: string; onSave: (area: { town: string; budget: Level; euro: number | null }, /** kept on this phone only */ here: Point | null) => void }) {
  const [town, setTown] = useState(area.town ?? '');
  const [here, setHere] = useState<Point | null>(null);
  const [level, setLevel] = useState<Level | null>(area.euro === null ? area.budget : null);
  const [amount, setAmount] = useState(area.euro === null ? '' : String(area.euro));
  const [note, setNote] = useState('');
  const [finding, setFinding] = useState(false);
  const euro = amount === '' ? null : Number(amount);
  const wrong = euro !== null && (euro < EURO.min || euro > EURO.max);
  const ready = town !== '' && (euro === null ? level !== null : !wrong);

  const find = () => {
    const sorry = () => { setFinding(false); setNote('We couldn’t find you. Pick your town from the list instead.'); };
    if (!navigator.geolocation) return sorry();
    setFinding(true);
    setNote('');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const at: Point = [coords.latitude, coords.longitude];
      const found = nearestTown(at);
      setFinding(false);
      if (!found) return setNote('You don’t seem to be in Malta or Gozo right now. Pick your town from the list.');
      setTown(found);
      setHere(at);
      setNote(`You’re in or near ${found}.`);
    }, sorry, { timeout: 12_000, maximumAge: 0 });
  };

  return (
    <form className={styles.area} onSubmit={(e) => { e.preventDefault(); if (ready) onSave({ town, budget: level ?? 'any', euro }, here); }}>
      <label htmlFor="plan-town">Where do you live?</label>
      <select id="plan-town" value={town} onChange={(e) => { setTown(e.target.value); setHere(null); setNote(''); }}>
        <option value="" disabled>Pick your town</option>
        {Object.entries(TOWNS).map(([island, towns]) => <optgroup key={island} label={island}>{towns.map((t) => <option key={t}>{t}</option>)}</optgroup>)}
      </select>
      <button type="button" className={styles.find} disabled={finding} onClick={find}><Icon name="pin" />{finding ? 'Finding you' : 'Use my location'}</button>
      <p className={styles.note} role="status">{note || 'We save your town, never your location.'}</p>

      <fieldset>
        <legend>What’s your weekly food budget?</legend>
        <div>
          {(Object.keys(LEVELS) as Level[]).map((l) => (
            <button key={l} type="button" aria-pressed={euro === null && level === l} onClick={() => { setLevel(l); setAmount(''); }}><b>{LEVELS[l]}</b><small>{ABOUT[l]}</small></button>
          ))}
        </div>
        <label className={styles.euro} data-on={euro !== null}>Or type an amount
          <span>€<input inputMode="numeric" autoComplete="off" value={amount} maxLength={3} placeholder="70" aria-describedby="plan-euro-note" onChange={(e) => { setAmount(e.target.value.replace(/\D/g, '')); }} /></span>
        </label>
        <p id="plan-euro-note" className={styles.note} role="status">{wrong ? `We can plan for €${EURO.min} to €${EURO.max} a week.` : 'For one person. Your calories stay the same.'}</p>
      </fieldset>
      <div className={styles.acts}><button className={styles.primary} disabled={!ready}>{button}</button></div>
    </form>
  );
}
