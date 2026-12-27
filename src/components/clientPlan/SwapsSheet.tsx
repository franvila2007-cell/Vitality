import type { Swap } from '@/lib/clientPlan/budget';
import { euro } from '@/lib/clientPlan/shopping';
import { dayName } from '@/lib/clientPlan/week';
import { CloseButton, Photo, Sheet } from './parts';
import styles from './plan.module.css';

/** Cheaper dishes for the meals to come. They choose: one, some or all. */
export default function SwapsSheet({ swaps, onSwap, onAll, onClose }: { swaps: Swap[]; onSwap: (s: Swap) => void; onAll: () => void; onClose: () => void }) {
  return (
    <Sheet label="Meals that fit your budget" onClose={onClose} className={styles.swaps}>
      <CloseButton onClick={onClose} />
      <div>
        <h2>{swaps.length ? <>Meals that fit <em>your budget</em></> : <>Your week <em>fits.</em></>}</h2>
        <p className={styles.lead}>{swaps.length ? 'From your own plan, with the same calories and protein to aim for.' : 'Your shopping list is up to date.'}</p>
        <ul>
          {swaps.map((s) => (
            <li key={`${s.day}|${s.slot}`}>
              <span><Photo recipe={s.to} sizes="72px" /></span>
              <p>
                <small>{dayName(s.day)}, {s.slot}</small>
                <strong>{s.to.name}</strong>
                <small>instead of {s.from.name}</small>
                <b>{s.saves === null ? 'Usually cheaper' : `About ${euro(s.saves)} less a plate`}</b>
              </p>
              <button onClick={() => onSwap(s)} aria-label={`Swap to ${s.to.name}`}>Swap</button>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${styles.acts} ${styles.recipeActs}`}>
        <button className={styles.primary} onClick={swaps.length ? onAll : onClose}>{swaps.length > 1 ? `Swap all ${swaps.length}` : swaps.length ? 'Swap it' : 'Back to my list'}</button>
      </div>
    </Sheet>
  );
}
