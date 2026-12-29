import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { charges, chargeOf } from '@/lib/clientPlan/charge';
import { EATING_OUT, type ClientMeal, type ClientRecipe } from '@/lib/clientPlan/plan';
import { Icon, Photo } from './parts';
import styles from './plan.module.css';

const mod = (n: number, m: number) => ((n % m) + m) % m;

// The turntable. Every option for a meal is a plate on a wheel whose centre
// sits below the screen; spinning it changes the meal. The wheel never ends:
// plates are placed by a running position, and the option is that position
// around the list. Only the five nearest plates are drawn.
export default function Plates({ options, choice, meals, slot, today, locked, other, cheer, onChoose, onOpen }: {
  /** Recipes for this meal; eating out is always the last plate */
  options: ClientRecipe[]; choice: string; meals: ClientMeal[]; slot: string; today: string;
  /** Eaten already, or a day gone by: the plate stays put */
  locked: boolean;
  /** They had something else: the planned plate steps back */
  other: boolean;
  /** A new tier was just reached */
  cheer: boolean;
  onChoose: (choice: string) => void; onOpen: () => void;
}) {
  const plates: (ClientRecipe | null)[] = [...options, null];
  const keyAt = (at: number) => plates[mod(at, plates.length)]?.key ?? EATING_OUT;
  const [pos, setPos] = useState(() => Math.max(0, plates.findIndex((p) => (p?.key ?? EATING_OUT) === choice)));
  // While it turns by more than a plate, every plate on the way is drawn, so none pops in.
  const [from, setFrom] = useState(pos);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ x: number; at: number; width: number } | null>(null);
  const moved = useRef(false);

  // Changed from outside (another device, or a save that failed): turn to it, the short way round.
  if (keyAt(pos) !== choice) {
    const to = plates.findIndex((p) => (p?.key ?? EATING_OUT) === choice);
    const steps = mod(to - pos, plates.length);
    if (to >= 0 && from !== pos) setFrom(pos);
    if (to >= 0) setPos(pos + (steps > plates.length / 2 ? steps - plates.length : steps));
  }

  const spin = (by: number) => {
    if (locked || !by) return;
    setFrom(pos);
    setPos(pos + by);
    onChoose(keyAt(pos + by));
  };
  const down = (e: PointerEvent) => {
    moved.current = false;
    if (locked || (e.pointerType === 'mouse' && e.button !== 0)) return;
    start.current = { x: e.clientX, at: e.timeStamp, width: e.currentTarget.clientWidth };
  };
  const move = (e: PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!moved.current && Math.abs(dx) < 7) return;
    if (!moved.current) { moved.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
    setDrag(Math.max(-1.2, Math.min(1.2, -dx / Math.min(260, s.width * 0.62))));
  };
  const up = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || !moved.current) return;
    const dx = e.clientX - s.x;
    const flick = Math.abs(dx) / Math.max(1, e.timeStamp - s.at) > 0.35;
    setDrag(null);
    if (Math.abs(dx) > 70 || (flick && Math.abs(dx) > 18)) spin(dx < 0 ? 1 : -1);
  };

  return (
    <>
      <div className={styles.table}>
        <div
          className={styles.wheel} data-dragging={drag !== null} data-locked={locked} data-other={other}
          style={{ '--pos': pos + (drag ?? 0) } as CSSProperties}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(null); }}
          onTransitionEnd={(e) => { if (e.propertyName === '--pos') setFrom(pos); }}
          onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); moved.current = false; } }}
        >
          {Array.from({ length: Math.abs(pos - from) + 5 }, (_, i) => Math.min(pos, from) - 2 + i).map((at) => {
            const d = at - pos;
            const recipe = plates[mod(at, plates.length)];
            return (
              <button
                key={at} className={styles.plate} style={{ '--at': at } as CSSProperties} tabIndex={d ? -1 : 0} aria-hidden={d ? true : undefined}
                disabled={d ? locked : !recipe} aria-label={recipe ? `See the recipe: ${recipe.name}` : 'Eating out'} onClick={() => (d ? spin(d) : onOpen())}
              >
                <span>
                  <i><Photo recipe={recipe} first sizes="(min-width: 860px) 460px, 300px" /></i>
                  {recipe?.kitchen?.latest && recipe.kitchen.made === today && <small className={styles.newTag}>New</small>}
                </span>
              </button>
            );
          })}
        </div>
        {/* One arc per meal of the day; it charges when the meal is logged, in the colour of the day's tier. */}
        <svg className={styles.ring} data-tier={chargeOf(meals) ?? undefined} data-cheer={cheer} viewBox="0 0 100 100" aria-hidden>
          {meals.map((m, i) => (
            <g key={m.slot} data-now={m.slot === slot} data-on={charges(m)} transform={`rotate(${-90 + (360 / meals.length) * i + 5} 50 50)`}>
              <circle cx="50" cy="50" r="48" pathLength="360" strokeDasharray={`${360 / meals.length - 10} 360`} />
              <circle cx="50" cy="50" r="48" pathLength="360" strokeDasharray={charges(m) ? `${360 / meals.length - 10} 360` : '0 360'} />
            </g>
          ))}
        </svg>
      </div>
      {!locked && (
        <div className={styles.spin}>
          <button aria-label="Previous option" onClick={() => spin(-1)}><Icon name="left" /></button>
          <p>Spin to change your {slot}</p>
          <button aria-label="Next option" onClick={() => spin(1)}><Icon name="right" /></button>
        </div>
      )}
    </>
  );
}
