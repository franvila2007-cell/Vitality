import { useState } from 'react';
import { parseKg } from '@/lib/clientPlan/progress';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { parseEuro } from '@/lib/clientPlan/spend';
import { shortDate } from '@/lib/clientPlan/week';
import { CloseButton, Sheet } from './parts';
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

/** What they paid for something, typed from the receipt. */
export function PriceSheet({ eyebrow, title, help, cents, onSave, onClose }: { eyebrow: string; title: React.ReactNode; help: string; cents: number | null; onSave: (cents: number | null) => void; onClose: () => void }) {
  const [text, setText] = useState(cents === null ? '' : (cents / 100).toFixed(2));
  const [wrong, setWrong] = useState(false);
  return (
    <Sheet label={eyebrow} onClose={onClose} className={`${styles.track} ${styles.weigh}`}>
      <CloseButton onClick={onClose} />
      <form onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return onSave(null); const c = parseEuro(text); if (c === null) return setWrong(true); onSave(c); }}>
        <div className={styles.trackBody}>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h2>{title}</h2>
          <label className={styles.bigKg} data-euro>€<input autoFocus aria-label="What you paid in euro" inputMode="decimal" autoComplete="off" maxLength={7} placeholder="0.00" value={text} onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); setWrong(false); }} aria-invalid={wrong} aria-describedby="price-help" /></label>
          <p id="price-help" className={styles.note} role={wrong ? 'alert' : undefined}>{wrong ? 'Type it like 3.50.' : help}</p>
        </div>
        <footer className={styles.trackFoot}><button className={styles.save} disabled={!text.trim() && cents === null}>{text.trim() || cents === null ? 'Save' : 'Clear it'}</button></footer>
      </form>
    </Sheet>
  );
}
