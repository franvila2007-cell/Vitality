import { COOK_TIMES, TIME, type CookTime } from '@/lib/mealPlan/cooking';
import { CloseButton, Icon, Sheet } from './parts';
import styles from './plan.module.css';

/** The refresh button: say how long you have, get four new options. */
export default function TimeSheet({ meal, time, onPick, onClose }: { meal: string; time: CookTime; onPick: (t: CookTime) => void; onClose: () => void }) {
  return (
    <Sheet label={`New ${meal} options`} onClose={onClose} className={`${styles.areaSheet} ${styles.timeSheet}`}>
      <CloseButton onClick={onClose} />
      <p className={styles.eyebrow}>4 new {meal} options</p>
      <h2>How long <em>do you have?</em></h2>
      <div>
        {COOK_TIMES.map((t) => <button key={t} aria-current={time === t || undefined} onClick={() => onPick(t)}><Icon name="clock" /><span><b>{TIME[t].label}</b><small>{TIME[t].about}</small></span><Icon name="arrow" /></button>)}
      </div>
      <p><button className={styles.link} onClick={() => onPick('any')}>Any time is fine</button></p>
      <p className={styles.note}>From starting to a finished plate, chopping included. Your calories and protein stay the same.</p>
    </Sheet>
  );
}
