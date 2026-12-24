import type { ClientPlan } from '@/lib/clientPlan/plan';
import { Icon, Logo, Photo } from './parts';
import styles from './plan.module.css';

/** The first thing a client sees, once per phone. Same look as the top of our website. */
export default function Welcome({ plan, onStart }: { plan: ClientPlan; onStart: () => void }) {
  // The last dish of their own if there is one (dinners come last), else the last dinner.
  const withPhoto = plan.recipes.filter((r) => r.photo && !r.kitchen);
  const cover = withPhoto.findLast((r) => r.why?.startsWith('Your ')) ?? withPhoto.at(-1) ?? null;
  return (
    <main className={styles.welcome}>
      <div className={styles.cover}><Photo recipe={cover} first sizes="max(100vw, 105vh)" /></div>
      <Logo />
      <div>
        <p className={styles.badge}>Made for you, by your Vitality coach</p>
        <h1>{plan.firstName}, your food is sorted.</h1>
        <p>{plan.recipes.filter((r) => !r.kitchen).length} recipes built around {plan.likes.length ? <>the food you like: <b>{plan.likes.join(', ').replace(/, ([^,]*)$/, ' and $1')}</b></> : 'your answers'}. Every day is already planned.</p>
        <ul>
          <li><b>Spin</b> the plate to change a meal</li>
          <li><b>Cook</b> one step at a time</li>
          <li><b>Tap</b> when you’ve eaten</li>
          <li><b>Tell us</b> what’s in your kitchen and get recipes from it</li>
        </ul>
        <button onClick={onStart}>Open my plan<Icon name="arrow" /></button>
      </div>
    </main>
  );
}
