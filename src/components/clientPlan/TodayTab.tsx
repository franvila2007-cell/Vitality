import { dayTotals, EATING_OUT, type ClientMeal, type ClientPlan, type PlanMacros, type TrainingTime } from '@/lib/clientPlan/plan';
import { dayName, plusDays } from '@/lib/clientPlan/week';
import { num, Photo, Tick } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

const TRAINING: { key: TrainingTime; label: string }[] = [
  { key: 'morning', label: 'Morning' }, { key: 'midday', label: 'Midday' }, { key: 'evening', label: 'Evening' }, { key: 'rest', label: 'Rest day' },
];
const MACROS: { key: keyof PlanMacros; label: string; unit: string }[] = [
  { key: 'kcal', label: 'kcal', unit: '' }, { key: 'protein', label: 'protein', unit: 'g' }, { key: 'carbs', label: 'carbs', unit: 'g' }, { key: 'fat', label: 'fat', unit: 'g' },
];

/** Tips only ever name the client's own meals, never foods, so they can't clash with their food rules. */
function trainingTip(when: TrainingTime | null, meals: ClientMeal[]): string {
  if (when === 'morning') return `Train first, then have ${meals[0].slot} when you finish.`;
  if (when === 'midday') return 'Have lunch after your session. Dinner stays as normal.';
  if (when === 'evening') return 'Have lunch 3 to 4 hours before you train. Dinner is your recovery meal.';
  if (when === 'rest') return `No timing to think about today. Eat your ${meals.length === 2 ? 'two' : 'three'} meals when they suit you.`;
  return 'Pick a time and we’ll tell you where your meals fit.';
}

export default function TodayTab({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const today = plan.days.find((d) => d.date === plan.today)!;
  const recipeOf = (m: ClientMeal) => plan.recipes.find((r) => r.key === m.choice) ?? null;
  const slotOf = (m: ClientMeal) => plan.slots.find((s) => s.slot === m.slot)!;

  const next = today.meals.find((m) => !m.eaten);
  const done = today.meals.filter((m) => m.eaten);
  const total = dayTotals(plan, today.meals);
  const eaten = dayTotals(plan, done);
  const day = dayName(plan.today);

  // Once today is finished, the big photo is tomorrow's first meal.
  const tomorrow = plan.days.find((d) => d.date === plusDays(plan.today, 1))!;
  const up = next ?? tomorrow.meals[0];
  const upDate = next ? today.date : tomorrow.date;
  const upRecipe = recipeOf(up);

  return (
    <>
      <div className={styles.hero}>
        <div className={`${styles.col} ${styles.heroGrid}`}>
          <div className={styles.intro}>
            <div className={styles.hello}>
              <h1>{next ? `Hi ${plan.firstName}, here is your ${day}` : `Well done, ${plan.firstName}. ${day} is finished`}</h1>
              <p aria-live="polite">{done.length} of {today.meals.length} eaten</p>
            </div>
            <dl className={styles.macros} aria-label="Today’s macros">
              {MACROS.map(({ key, label, unit }) => (
                <div key={key}>
                  <dd>{num(total[key])}{unit && <small> {unit}</small>}</dd>
                  <dt>{label}</dt>
                  <dd className={styles.bar} role="progressbar" aria-label={`${label} eaten`} aria-valuenow={eaten[key]} aria-valuemin={0} aria-valuemax={total[key]}>
                    <b style={{ transform: `scaleX(${total[key] ? eaten[key] / total[key] : 0})` }} />
                  </dd>
                </div>
              ))}
            </dl>
            {today.meals.some((m) => m.choice === EATING_OUT) && <p className={styles.note}>Eating out counts towards calories only.</p>}
          </div>

          <section className={styles.next} aria-label={next ? 'Next meal' : 'Tomorrow’s first meal'} key={`${upDate}${up.slot}${up.choice}`}>
            <div className={styles.photo}><Photo recipe={upRecipe} first alt={upRecipe?.name} sizes="(min-width: 860px) 620px, (min-width: 520px) 480px, 100vw" /></div>
            <div className={styles.nextText}>
              <p className={styles.slot}>{next ? slotOf(up).label : `First up tomorrow: ${slotOf(up).label.toLowerCase()}`}</p>
              <h2>{upRecipe?.name ?? 'Eating out'}</h2>
              {upRecipe
                ? <p className={styles.facts}>{num(upRecipe.kcal)} kcal, {upRecipe.protein} g protein</p>
                : <p className={styles.facts}>We keep about {num(slotOf(up).kcal)} kcal for it. Choose a main with protein and vegetables that fits your food rules, and ask for sauces on the side.</p>}
              <div className={styles.acts}>
                {upRecipe && next && <button className={styles.primary} onClick={() => act.open({ type: 'cook', day: upDate, slot: up.slot, step: 0 })}>Start cooking</button>}
                {upRecipe && <button onClick={() => act.open({ type: 'recipe', day: upDate, slot: up.slot })}>Recipe</button>}
                <button onClick={() => act.open({ type: 'swap', day: upDate, slot: up.slot })}>{upRecipe ? 'Swap' : 'Choose a recipe instead'}</button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className={`${styles.col} ${styles.below}`}>
        <section className={styles.block}>
          <h2>Today’s meals</h2>
          <ul className={styles.meals}>
            {today.meals.map((m) => {
              const r = recipeOf(m);
              const s = slotOf(m);
              return (
                <li key={m.slot} data-on={m.eaten}>
                  <button className={styles.mealOpen} onClick={() => act.open({ type: r ? 'recipe' : 'swap', day: today.date, slot: m.slot })}>
                    <span className={styles.thumb}><Photo recipe={r} sizes="120px" /></span>
                    <span>
                      <small>{s.label}</small>
                      <strong>{r?.name ?? 'Eating out'}</strong>
                      <small>{r ? `${num(r.kcal)} kcal, ${r.protein} g protein` : `About ${num(s.kcal)} kcal set aside`}</small>
                    </span>
                  </button>
                  <button className={styles.tick} aria-pressed={m.eaten} aria-label={`${s.label} eaten`} onClick={() => act.eat(today.date, m.slot, !m.eaten)}><Tick /></button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.training}>
          <h2>When are you training today?</h2>
          <div className={styles.choices} role="group" aria-label="Training time">
            {TRAINING.map((t) => <button key={t.key} aria-pressed={plan.training === t.key} onClick={() => act.train(t.key)}>{t.label}</button>)}
          </div>
          <p aria-live="polite">{trainingTip(plan.training, today.meals)}</p>
        </section>
      </div>
    </>
  );
}
