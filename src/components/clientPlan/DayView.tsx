import { dayTotals, EATING_OUT, type ClientMeal, type ClientPlan, type PlanMacros, type TrainingTime } from '@/lib/clientPlan/plan';
import { dayName, plusDays, shortDate } from '@/lib/clientPlan/week';
import { DishName, Icon, num, Rolling } from './parts';
import type { PlanActions } from './PlanApp';
import Plates from './Plates';
import styles from './plan.module.css';

const TRAINING: { key: TrainingTime; label: string }[] = [
  { key: 'morning', label: 'Morning' }, { key: 'midday', label: 'Midday' }, { key: 'evening', label: 'Evening' }, { key: 'rest', label: 'Rest day' },
];
const MACROS: { key: keyof PlanMacros; label: string; unit: string }[] = [
  { key: 'kcal', label: 'kcal', unit: '' }, { key: 'protein', label: 'protein', unit: 'g' }, { key: 'carbs', label: 'carbs', unit: 'g' }, { key: 'fat', label: 'fat', unit: 'g' },
];

/** Tips only ever name the client's own meals, never foods, so they can't clash with their food rules. */
function trainingTip(when: TrainingTime | null, meals: ClientMeal[], usual: ClientPlan['usualTraining']): string {
  if (when === 'morning') return `Train first, then have ${meals[0].slot} when you finish.`;
  if (when === 'midday') return 'Have lunch after your session. Dinner stays as normal.';
  if (when === 'evening') return 'Have lunch 3 to 4 hours before you train. Dinner is your recovery meal.';
  if (when === 'rest') return `No timing to think about. Eat your ${meals.length === 2 ? 'two' : 'three'} meals when they suit you.`;
  if (usual) return `You usually train ${usual === 'midday' ? 'at midday' : `in the ${usual}`}. Tap a time and we’ll tell you where your meals fit.`;
  return 'Pick a time and we’ll tell you where your meals fit.';
}

/** One day on the table: pick the meal, spin the plate, cook it, eat it. */
export default function DayView({ plan, date, slot, act }: { plan: ClientPlan; date: string; slot: ClientMeal['slot']; act: PlanActions }) {
  const day = plan.days.find((d) => d.date === date)!;
  const meal = day.meals.find((m) => m.slot === slot)!;
  const { label, kcal } = plan.slots.find((s) => s.slot === slot)!;
  const recipe = plan.recipes.find((r) => r.key === meal.choice) ?? null;
  const isToday = date === plan.today;
  // Yesterday can still be ticked; the server allows the same.
  const canEat = date <= plan.today && date >= plusDays(plan.today, -1);
  const total = dayTotals(plan, day.meals);
  const eaten = dayTotals(plan, day.meals.filter((m) => m.eaten));
  const finished = isToday && day.meals.every((m) => m.eaten);
  const first = plan.days.find((d) => d.date === plusDays(plan.today, 1))!.meals[0];
  const firstName = plan.recipes.find((r) => r.key === first.choice)?.name;

  return (
    <div className={styles.dayView}>
      <div className={styles.stage}>
        <div className={styles.meals} role="group" aria-label="Meal">
          {day.meals.map((m) => (
            <button key={m.slot} aria-pressed={m.slot === slot} onClick={() => act.show(date, m.slot)}>
              {m.eaten && <Icon name="tick" />}{plan.slots.find((s) => s.slot === m.slot)!.label}
            </button>
          ))}
        </div>
        <Plates
          key={`${date}|${slot}`} options={plan.recipes.filter((r) => r.slot === slot)} choice={meal.choice} meals={day.meals} slot={slot} locked={meal.eaten || date < plan.today}
          onChoose={(c) => act.swap(date, slot, c)} onOpen={() => act.open({ type: 'recipe', day: date, slot })}
        />
      </div>

      <div className={styles.side}>
        <section className={styles.dish} aria-label={label}>
          {recipe?.why && <p className={styles.why}><Icon name="heart" />{recipe.why}</p>}
          <h1 aria-live="polite">{recipe ? <DishName name={recipe.name} /> : <>Eating out. <em>Enjoy it.</em></>}</h1>
          {recipe
            ? <p>{num(recipe.kcal)} kcal, {recipe.protein} g protein <button className={styles.link} onClick={() => act.open({ type: 'recipe', day: date, slot })}>See the recipe</button></p>
            : <p>We keep about {num(kcal)} kcal for it. Choose a main with protein and vegetables that fits your food rules, and ask for sauces on the side.</p>}
          <div className={styles.acts}>
            {recipe && !meal.eaten && date >= plan.today && <button className={styles.primary} onClick={() => act.open({ type: 'cook', day: date, slot, step: 0 })}>Start cooking<Icon name="arrow" /></button>}
            {canEat && (meal.eaten
              ? <button className={styles.done} onClick={() => act.eat(date, slot, false)}><Icon name="tick" />Eaten<small>Undo</small></button>
              : <button onClick={() => act.eat(date, slot, true)}>I’ve eaten it</button>)}
          </div>
        </section>

        {finished && (
          <section className={styles.finished}>
            <h2>{dayName(date)}, <em>done.</em></h2>
            <p>First up tomorrow: {firstName ? firstName.replace(/^./, (c) => c.toLowerCase()) : 'eating out'}.</p>
            <button onClick={() => act.show(plusDays(plan.today, 1), first.slot)}>See tomorrow<Icon name="arrow" /></button>
          </section>
        )}

        <section className={styles.total} aria-label="The day’s macros">
          <p className={styles.eyebrow}>{isToday ? 'Your day' : `Your ${dayName(date)}`} adds up to</p>
          <dl>
            {MACROS.map((m) => (
              <div key={m.key}>
                <dd><Rolling value={total[m.key]} />{m.unit && <small>{m.unit}</small>}</dd>
                <dt>{m.label}</dt>
                <dd className={styles.bar} role="progressbar" aria-label={`${m.label} eaten`} aria-valuenow={eaten[m.key]} aria-valuemin={0} aria-valuemax={total[m.key]}>
                  <b style={{ transform: `scaleX(${total[m.key] ? eaten[m.key] / total[m.key] : 0})` }} />
                </dd>
              </div>
            ))}
          </dl>
          {day.meals.some((m) => m.choice === EATING_OUT) && <p className={styles.note}>Eating out counts towards calories only.</p>}
        </section>

        {isToday && !finished && (
          <section className={styles.training}>
            <h2>Training today?</h2>
            <div role="group" aria-label="Training time">
              {TRAINING.map((t) => <button key={t.key} aria-pressed={plan.training === t.key} onClick={() => act.train(t.key)}>{t.label}</button>)}
            </div>
            <p aria-live="polite">{trainingTip(plan.training, day.meals, plan.usualTraining)}</p>
          </section>
        )}
      </div>
    </div>
  );
}

/** The two weeks as a row of small rings: each fills as the day's meals are eaten. */
export function DayStrip({ plan, date, onPick }: { plan: ClientPlan; date: string; onPick: (date: string) => void }) {
  return (
    <nav className={styles.strip} aria-label="Day">
      {[plan.days.slice(0, 7), plan.days.slice(7)].map((week, i) => (
        <div key={i}>
          {week.map((d) => (
            <button
              key={d.date} aria-label={`${dayName(d.date)} ${shortDate(d.date)}`} aria-current={d.date === plan.today ? 'date' : undefined} aria-pressed={d.date === date} onClick={() => onPick(d.date)}
              ref={(el) => { if (el && d.date === date) el.parentElement!.parentElement!.scrollLeft = i * el.parentElement!.clientWidth; }}
            >
              {dayName(d.date)[0]}
              <span style={{ '--eaten': d.meals.filter((m) => m.eaten).length / d.meals.length } as React.CSSProperties}><b>{Number(d.date.slice(8))}</b></span>
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
