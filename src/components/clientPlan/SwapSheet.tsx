import { EATING_OUT, type ClientMeal, type ClientPlan } from '@/lib/clientPlan/plan';
import { dayName } from '@/lib/clientPlan/week';
import { CloseButton, num, Photo, Sheet } from './parts';
import styles from './plan.module.css';

export default function SwapSheet({ plan, day, meal, onChoose, onClose }: {
  plan: ClientPlan; day: string; meal: ClientMeal; onChoose: (choice: string) => void; onClose: () => void;
}) {
  const slot = plan.slots.find((s) => s.slot === meal.slot)!;
  const title = `Swap ${day === plan.today ? 'today' : dayName(day)}’s ${meal.slot}`;
  return (
    <Sheet label={title} onClose={onClose} className={styles.swapSheet}>
      <CloseButton onClick={onClose} />
      <h2>{title}</h2>
      <p className={styles.swapLead}>Every option here is a {meal.slot} from your own plan.</p>
      <div className={styles.options}>
        {plan.recipes.filter((r) => r.slot === meal.slot && r.key !== meal.choice).map((r) => (
          <button key={r.key} onClick={() => onChoose(r.key)}>
            <span className={styles.optionPhoto}><Photo recipe={r} sizes="(min-width: 700px) 340px, 130px" first /></span>
            <span><strong>{r.name}</strong><small>{num(r.kcal)} kcal, {r.protein} g protein</small></span>
          </button>
        ))}
        {meal.choice !== EATING_OUT && (
          <button onClick={() => onChoose(EATING_OUT)}>
            <span className={styles.optionPhoto}><Photo recipe={null} sizes="130px" /></span>
            <span><strong>I’m eating out</strong><small>We keep about {num(slot.kcal)} kcal for it</small></span>
          </button>
        )}
      </div>
    </Sheet>
  );
}
