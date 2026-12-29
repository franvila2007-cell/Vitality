import { useEffect, useRef, useState } from 'react';
import { guidesFor } from '@/lib/clientPlan/howto';
import type { ClientRecipe } from '@/lib/clientPlan/plan';
import { amount, CloseButton, Photo, Sheet } from './parts';
import styles from './plan.module.css';

export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export default function CookMode({ recipe, startAt, timeLeft, onTimer, onStopTimer, onFinish, onClose }: {
  recipe: ClientRecipe; startAt: number;
  /** ms left on a step's timer, or null when none is set */
  timeLeft: (step: number) => number | null;
  onTimer: (step: number, minutes: number) => void; onStopTimer: (step: number) => void;
  onFinish: () => void; onClose: () => void;
}) {
  const [n, setN] = useState(Math.min(startAt, recipe.steps.length - 1));
  const [side, setSide] = useState<'foods' | 'tips' | null>(null);
  const guides = guidesFor(recipe);
  const text = useRef<HTMLParagraphElement>(null);
  const step = recipe.steps[n];
  const last = n === recipe.steps.length - 1;
  const left = timeLeft(n);

  // Keep the screen on while cooking, where the phone allows it.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const keep = async () => {
      if (document.visibilityState !== 'visible') return;
      const l = await navigator.wakeLock?.request('screen').catch(() => null);
      if (over) l?.release(); else lock = l ?? null;
    };
    keep();
    document.addEventListener('visibilitychange', keep);
    return () => { over = true; document.removeEventListener('visibilitychange', keep); lock?.release(); };
  }, []);

  const go = (to: number) => { setN(to); setSide(null); text.current?.parentElement?.scrollTo(0, 0); };

  return (
    <Sheet label={`Cooking ${recipe.name}`} onClose={onClose} className={styles.cook}>
      <div className={styles.cover}><Photo recipe={recipe} first sizes="100vw" /></div>
      <div className={styles.cookTop}>
        <div className={styles.progress} aria-hidden>{recipe.steps.map((_, i) => <i key={i} data-on={i <= n} />)}</div>
        <div className={styles.cookBar}>
          <p style={{ whiteSpace: 'nowrap' }}>{n + 1} of {recipe.steps.length}</p>
          {side ? <button className={styles.cookList} onClick={() => setSide(null)}>Back to the step</button> : <>
            {guides.length > 0 && <button className={styles.cookList} onClick={() => setSide('tips')}>Help</button>}
            <button className={styles.cookList} onClick={() => setSide('foods')}>Ingredients</button>
          </>}
          <CloseButton onClick={onClose} />
        </div>
      </div>
      <div className={styles.cookText}>
        {side === 'tips'
          ? <div className={styles.tips}>{guides.map((g) => <section key={g.key}><h3>{g.title}</h3><ul>{g.steps.map((s) => <li key={s}>{s}</li>)}</ul><p><b>It’s ready when:</b> {g.ready}</p></section>)}</div>
          : side === 'foods'
          ? <ul className={styles.ingredients}>{recipe.ingredients.map((i) => <li key={i.name}><span>{i.name}</span><b>{amount(i.grams)}</b></li>)}</ul>
          : (
            <>
              <p ref={text} key={n} aria-live="polite" data-long={step.text.length > 110}>{step.text}</p>
              {step.minutes !== null && (left === null
                ? <button className={styles.timer} onClick={() => onTimer(n, step.minutes!)}>Start {step.minutes} minute timer</button>
                : (
                  <div className={styles.running} data-done={left <= 0} role="timer">
                    <strong>{left > 0 ? clock(left) : 'Time’s up'}</strong>
                    <button onClick={() => onStopTimer(n)}>{left > 0 ? 'Cancel timer' : 'OK'}</button>
                  </div>
                ))}
            </>
          )}
      </div>
      <div className={styles.cookActs}>
        <button disabled={n === 0} onClick={() => go(n - 1)}>Back</button>
        <button className={styles.cookNext} onClick={() => (last ? onFinish() : go(n + 1))}>{last ? 'Done, time to eat' : 'Next step'}</button>
      </div>
    </Sheet>
  );
}
