import { COOK_TIMES, TIME, type CookTime } from '@/lib/mealPlan/cooking';
import { CloseButton, Icon, Sheet } from './parts';
import styles from './plan.module.css';

/** The refresh button: say how long you have, get four new options. */
export default function TimeSheet({ meal, note, time, onPick, onClose }: { /** 'breakfast', or null for the whole day */ meal: string | null; note?: string; time: CookTime; onPick: (t: CookTime) => void; onClose: () => void }) {
  return (
    <Sheet label={meal ? `New ${meal} options` : 'New recipes for the day'} onClose={onClose} className={`${styles.areaSheet} ${styles.timeSheet}`}>
      <CloseButton onClick={onClose} />
      <p className={styles.eyebrow}>{meal ? `4 new ${meal} options` : 'New recipes for the day'}</p>
      <h2>How long <em>{meal ? 'do you have?' : 'per meal?'}</em></h2>
      {note && <p>{note}</p>}
      <div>
        {COOK_TIMES.map((t) => <button key={t} aria-current={time === t || undefined} onClick={() => onPick(t)}><Icon name="clock" /><span><b>{TIME[t].label}</b><small>{TIME[t].about}</small></span><Icon name="arrow" /></button>)}
      </div>
      <p><button className={styles.link} onClick={() => onPick('any')}>Any time is fine</button></p>
      <p className={styles.note}>From starting to a finished plate, chopping included. Your calories and protein stay the same.</p>
    </Sheet>
  );
}
