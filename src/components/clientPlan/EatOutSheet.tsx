import { useState } from 'react';
import { placesFor } from '@/lib/clientPlan/log';
import type { ClientMeal, ClientPlan } from '@/lib/clientPlan/plan';
import { CloseButton, Icon, num, Sheet } from './parts';
import styles from './plan.module.css';

/** "Where are you going?" then a few good things to order there. Only dishes that fit their food rules ever get here. */
export default function EatOutSheet({ plan, slot, order, onPick, onClose }: { plan: ClientPlan; slot: ClientMeal['slot']; order: string | null; onPick: (order: string) => void; onClose: () => void }) {
  const places = placesFor(plan, slot);
  const [at, setAt] = useState(() => places.find((p) => p.orders.some((o) => o.key === order))?.key ?? null);
  const place = places.find((p) => p.key === at);
  const { kcal } = plan.slots.find((s) => s.slot === slot)!;
  return (
    <Sheet label="What to order" onClose={onClose} className={styles.track}>
      <CloseButton onClick={onClose} />
      <div className={styles.trackBody}>
        <p className={styles.eyebrow}>Eating out</p>
        <h2>Where are you <em>going?</em></h2>
        <div className={styles.places} role="group" aria-label="Kind of place">
          {places.map((p) => <button key={p.key} aria-pressed={p.key === at} onClick={() => setAt(p.key)}>{p.name}</button>)}
        </div>
        {place ? (
          <section key={place.key} className={styles.orders} aria-label={place.name}>
            <h3>Good things to order</h3>
            {place.orders.map((o, i) => (
              <button key={o.key} aria-pressed={o.key === order} onClick={() => onPick(o.key)}>
                {i === 0 && place.orders.length > 1 && <small>Closest to your plan</small>}
                <b>{o.name}</b>
                <span>About {num(o.kcal)} kcal, {o.protein} g protein</span>
                {o.ask && <span>{o.ask}</span>}
                <i><Icon name={o.key === order ? 'tick' : 'right'} /></i>
              </button>
            ))}
          </section>
        ) : <p className={styles.lead}>Pick a place and we’ll show you what to order. Your plan keeps about {num(kcal)} kcal for this meal.</p>}
        <h3>Anywhere you go</h3>
        <ul className={styles.anywhere}>
          <li>Start with a main that has protein and vegetables.</li>
          <li>Ask for sauces and dressings on the side.</li>
          <li>Eat until you’ve had enough. There’s no need to finish it.</li>
        </ul>
        <p className={styles.note}>Every kitchen cooks differently, so these numbers are a rough guess. Always tell the restaurant about any allergy.</p>
      </div>
    </Sheet>
  );
}
