import { answered, charges, chargeOf, nextMeal, OTHER_LABEL } from '@/lib/clientPlan/charge';
import { daySoFar, orderOf } from '@/lib/clientPlan/log';
import { dayTotals, EATING_OUT, type ClientMeal, type ClientPlan, type PlanMacros, type TrainingTime } from '@/lib/clientPlan/plan';
import { sessionName } from '@/lib/clientPlan/training';
import { dayName, plusDays, shortDate } from '@/lib/clientPlan/week';
import { ChargeCard } from './Charge';
import { useKept, workoutKey } from './onPhone';
import { DishName, Icon, num, Rolling } from './parts';
import type { PlanActions } from './PlanApp';
import Plates from './Plates';
import styles from './plan.module.css';

const TRAINING: { key: TrainingTime; label: string }[] = [
  { key: 'morning', label: 'Morning' }, { key: 'midday', label: 'Midday' }, { key: 'evening', label: 'Evening' }, { key: 'rest', label: 'Rest day' },
];
const MACROS: { key: keyof PlanMacros; label: string; unit: string }[] = [
  { key: 'protein', label: 'protein', unit: 'g' }, { key: 'carbs', label: 'carbs', unit: 'g' }, { key: 'fat', label: 'fat', unit: 'g' },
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

/** The plan's own dishes, the newest options from their kitchen, and whatever is on the plate now. */
const onTheWheel = (plan: ClientPlan, slot: ClientMeal['slot'], choice: string) => {
  const all = plan.recipes.filter((r) => r.slot === slot);
  const newest = all.filter((r) => r.kitchen?.latest);
  return all.filter((r) => !r.kitchen || newest.includes(r) || r.key === choice);
};

/** A new dish for every meal still open that day, without the same main food twice when there's a choice. */
function freshDay(plan: ClientPlan, date: string): { slot: ClientMeal['slot']; key: string }[] {
  const open = plan.days.find((d) => d.date === date)!.meals.filter((m) => !answered(m));
  const used = new Set<string>();
  const picks = open.flatMap((m) => {
    const options = plan.recipes.filter((r) => r.slot === m.slot && r.kitchen?.latest && r.kitchen.made === plan.today);
    if (!options.length || options.some((r) => r.key === m.choice)) return [];
    const main = (r: (typeof options)[number]) => r.ingredients.find((i) => i.group === 'protein')?.food ?? r.key;
    const r = options.find((x) => !used.has(main(x))) ?? options[0];
    used.add(main(r));
    return [{ slot: m.slot, key: r.key }];
  });
  return picks.length > 1 ? picks : [];
}

/** One day on the table: pick the meal, spin the plate, cook it, eat it. */
export default function DayView({ plan, date, slot, cheer, act }: { plan: ClientPlan; date: string; slot: ClientMeal['slot']; /** a new tier was just reached */ cheer: boolean; act: PlanActions }) {
  const day = plan.days.find((d) => d.date === date)!;
  const meal = day.meals.find((m) => m.slot === slot)!;
  const { label, kcal } = plan.slots.find((s) => s.slot === slot)!;
  const recipe = plan.recipes.find((r) => r.key === meal.choice) ?? null;
  const isToday = date === plan.today;
  // Yesterday can still be ticked; the server allows the same.
  const canEat = date <= plan.today && date >= plusDays(plan.today, -1);
  const total = dayTotals(plan, day.meals);
  const soFar = daySoFar(plan, day);
  const order = meal.choice === EATING_OUT ? orderOf(plan, meal.order) : null;
  const sessions = plan.sessions.filter((s) => s.day === date);
  const weighed = plan.progress.checkins.find((c) => c.day === plan.today)?.kg;
  const finished = isToday && day.meals.every(answered);
  const first = plan.days.find((d) => d.date === plusDays(plan.today, 1))!.meals[0];
  const labelOf = (s: ClientMeal['slot']) => plan.slots.find((x) => x.slot === s)!.label;
  const next = meal.other && nextMeal(plan.days, plan.today, date, slot);
  const nextLabel = next && (next.date === date ? labelOf(next.slot) : `${next.date === plan.today ? 'Today' : next.date === plusDays(plan.today, 1) ? 'Tomorrow' : dayName(next.date)}’s ${next.slot}`);
  const { kitchen } = plan;
  const ready = plan.recipes.filter((r) => r.slot === slot && r.kitchen?.latest && r.kitchen.made === plan.today);
  const openMeals = date >= plan.today ? day.meals.filter((m) => !answered(m)) : [];
  const newDay = kitchen.making.length ? [] : freshDay(plan, date);
  const writingDay = openMeals.length > 1 && openMeals.every((m) => kitchen.making.includes(m.slot));
  const dayWord = isToday ? 'today' : date === plusDays(plan.today, 1) ? 'tomorrow' : dayName(date);
  const [unfinished] = useKept(workoutKey());
  const firstName = plan.recipes.find((r) => r.key === first.choice)?.name;

  return (
    <div className={styles.dayView}>
      <div className={styles.stage}>
        <div className={styles.meals} role="group" aria-label="Meal">
          {day.meals.map((m) => (
            <button key={m.slot} aria-pressed={m.slot === slot} onClick={() => act.show(date, m.slot)}>
              {charges(m) && <Icon name="tick" />}{plan.slots.find((s) => s.slot === m.slot)!.label}
            </button>
          ))}
        </div>
        <Plates
          key={`${date}|${slot}`} options={onTheWheel(plan, slot, meal.choice)} choice={meal.choice} meals={day.meals} slot={slot} locked={answered(meal) || date < plan.today} other={!!meal.other} cheer={cheer} today={plan.today}
          onChoose={(c) => act.swap(date, slot, c)} onOpen={() => act.open({ type: 'recipe', day: date, slot })}
        />
      </div>

      <div className={styles.side}>
        <section className={styles.dish} aria-label={label}>
          {meal.other ? (
            <>
              <h1>{meal.other.size === 'skipped' ? <>Skipped. <em>Thanks for telling us.</em></> : <>Something else. <em>No problem.</em></>}</h1>
              <p role="status">Logged. That’s one meal out of {plan.slots.length * 7}.{nextLabel && ` ${nextLabel} stays as planned.`}</p>
              <p className={styles.logged}>
                <b>{meal.had?.name ?? OTHER_LABEL[meal.other.size]}</b>{meal.other.size !== 'skipped' && <>, about {num(meal.other.kcal)} kcal (rough guess)</>}
                {meal.other.note && <span>“{meal.other.note}”</span>}
              </p>
              {next?.date === date && <div className={styles.acts}><button className={styles.primary} onClick={() => act.show(date, next.slot)}>See {next.slot}<Icon name="arrow" /></button></div>}
              {canEat && (
                <p className={styles.fix}>
                  <button className={styles.link} onClick={() => act.open({ type: 'other', day: date, slot })}>Change</button>
                  <button className={styles.link} onClick={() => act.other(date, slot, null)}>Undo</button>
                </p>
              )}
            </>
          ) : (<>
          {recipe?.kitchen && <p className={styles.why}><Icon name="heart" />From your kitchen</p>}
          {recipe?.why && <p className={styles.why}><Icon name="heart" />{recipe.why}</p>}
          <h1 aria-live="polite">{recipe ? <DishName name={recipe.name} /> : order && !meal.had?.items ? <DishName name={order.name} /> : <>Eating out. <em>Enjoy it.</em></>}</h1>
          {recipe
            ? <p>{recipe.minutes !== null && `About ${recipe.minutes} min, `}{num(recipe.kcal)} kcal, {recipe.protein} g protein <button className={styles.link} onClick={() => act.open({ type: 'recipe', day: date, slot })}>See the recipe</button></p>
            : meal.eaten && meal.had?.items ? <p>{meal.had.name}. About {num(meal.had.kcal)} kcal (rough guess).</p>
            : order ? <p>About {num(order.kcal)} kcal, {order.protein} g protein (rough guess). {order.ask} {!meal.eaten && date >= plan.today && <button className={styles.link} onClick={() => act.open({ type: 'order', day: date, slot })}>Change</button>}</p>
            : <p>We keep about {num(kcal)} kcal for it. Tell us where you’re going and we’ll help you order.</p>}
          {recipe?.similar && <p className={styles.note}>The photo shows a similar dish.</p>}
          <div className={styles.acts}>
            {recipe && !meal.eaten && date >= plan.today && <button className={styles.primary} onClick={() => act.open({ type: 'cook', day: date, slot, step: 0 })}>Start cooking<Icon name="arrow" /></button>}
            {!recipe && !order && !meal.eaten && date >= plan.today && plan.out.length > 0 && <button className={styles.primary} onClick={() => act.open({ type: 'order', day: date, slot })}>Help me order<Icon name="arrow" /></button>}
            {canEat && (meal.eaten
              ? <button className={styles.done} onClick={() => act.eat(date, slot, false)}><Icon name="tick" />Eaten<small>Undo</small></button>
              : <button className={order ? styles.primary : undefined} onClick={() => act.eat(date, slot, true)}>I’ve eaten it</button>)}
          </div>
          {canEat && !meal.eaten && <button className={`${styles.link} ${styles.else}`} onClick={() => act.open({ type: 'other', day: date, slot })}>{recipe || order ? 'I had something else' : 'Tell us what you had'}</button>}
          {meal.eaten && recipe && (recipe.rating
            ? <p className={styles.rated}><Icon name={recipe.rating === 'love' ? 'heart' : 'tick'} />{recipe.rating === 'love' ? 'You love this one' : 'We’ll leave this one out'}<button className={styles.link} onClick={() => act.rate(recipe.key, null)}>Undo</button></p>
            : <p className={styles.rate}><span>How was it?</span><button onClick={() => act.rate(recipe.key, 'love')}><Icon name="heart" />Loved it</button><button onClick={() => act.rate(recipe.key, 'no')}>Not for me</button></p>)}
          {date >= plan.today && !meal.eaten && (kitchen.making.includes(slot)
            ? <p className={styles.fresh} role="status">Writing {writingDay ? `new recipes for ${dayWord}` : `4 new ${slot} options`}. It takes a minute or two.</p>
            : newDay.length > 0
              ? <div className={styles.newDay} role="status"><p><b>Your new {isToday ? 'day' : dayWord} is ready</b>{newDay.map((n) => plan.recipes.find((r) => r.key === n.key)!.name).join(', ')}</p><button onClick={() => { newDay.forEach((n) => act.swap(date, n.slot, n.key)); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }}>Put them on {dayWord}</button></div>
            : ready.length > 0 && !ready.some((r) => r.key === meal.choice)
              ? <p className={styles.fresh}><button className={styles.link} onClick={() => { act.swap(date, slot, ready[0].key); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }}>See your {ready.length} new {slot} {ready.length === 1 ? 'option' : 'options'}</button></p>
              : kitchen.left > 0 && (
                <p className={styles.freshActs}>
                  <button className={styles.refresh} onClick={() => act.fresh([slot], date)}><Icon name="refresh" />New {slot}</button>
                  {openMeals.length > 1 && kitchen.left >= openMeals.length && !kitchen.making.length && <button className={styles.refresh} onClick={() => act.fresh(openMeals.map((m) => m.slot), date)}><Icon name="refresh" />New recipes for {dayWord}</button>}
                </p>))}
          </>)}
        </section>

        <ChargeCard plan={plan} date={date} />

        {finished && (
          <section className={styles.finished}>
            <h2>{dayName(date)}, <em>done.</em></h2>
            <p>First up tomorrow: {firstName ? firstName.replace(/^./, (c) => c.toLowerCase()) : 'eating out'}.</p>
            <button onClick={() => act.show(plusDays(plan.today, 1), first.slot)}>See tomorrow<Icon name="arrow" /></button>
          </section>
        )}

        {date <= plan.today ? (
          <section className={styles.total} aria-label="Eaten so far">
            <p className={styles.eyebrow}>{isToday ? 'Today so far' : `Your ${dayName(date)}`}</p>
            <p className={styles.soFar}><b><Rolling value={soFar.kcal} /></b> of {num(total.kcal)} kcal</p>
            <div className={styles.bar} role="progressbar" aria-label="Calories so far" aria-valuenow={Math.min(soFar.kcal, total.kcal)} aria-valuemin={0} aria-valuemax={total.kcal}>
              <b style={{ transform: `scaleX(${total.kcal ? Math.min(1, soFar.kcal / total.kcal) : 0})` }} />
            </div>
            <dl>
              {MACROS.map((m) => <div key={m.key}><dd><Rolling value={soFar[m.key]} /><small>{m.unit}</small></dd><dt>{m.label}{total[m.key] > 0 && <span>of {total[m.key]} g</span>}</dt></div>)}
            </dl>
            {(soFar.rough || soFar.gaps) && <p className={styles.note}>{soFar.rough && 'Meals that weren’t from your plan are a rough guess. '}{soFar.gaps && 'Protein, carbs and fat only count foods we have numbers for.'}</p>}
          </section>
        ) : (
          <section className={styles.total} aria-label="The day’s macros">
            <p className={styles.eyebrow}>Your {dayName(date)} adds up to</p>
            <p className={styles.soFar}><b><Rolling value={total.kcal} /></b> kcal</p>
            <dl>{MACROS.map((m) => <div key={m.key}><dd><Rolling value={total[m.key]} /><small>{m.unit}</small></dd><dt>{m.label}</dt></div>)}</dl>
            {day.meals.some((m) => m.choice === EATING_OUT && !m.order) && <p className={styles.note}>Eating out counts towards calories only.</p>}
          </section>
        )}

        {canEat && (
          <section className={styles.addDay} aria-label="Add to your day">
            <button data-on={!!day.extra} onClick={() => act.open({ type: 'extra', day: date })}><Icon name={day.extra ? 'tick' : 'plus'} /><b>Snack or drink</b><span>{day.extra ? `${num(day.extra.kcal)} kcal` : 'Add one'}</span></button>
            <button data-on={sessions.length > 0} onClick={() => act.open({ type: 'train', day: date })}><Icon name={sessions.length ? 'tick' : 'plus'} /><b>Training</b><span>{sessions.length ? sessions.map(sessionName).join(', ') : unfinished ? 'Carry on' : 'Start or log'}</span></button>
            {isToday && plan.progress.weight && <button data-on={!!weighed} onClick={() => act.open({ type: 'weigh' })}><Icon name={weighed ? 'tick' : 'plus'} /><b>Weight</b><span>{weighed ? `${weighed} kg` : 'Log it'}</span></button>}
            <div className={styles.water} data-on={day.water > 0}>
              <p><b>Water</b><span aria-live="polite">{day.water ? `${day.water} ${day.water === 1 ? 'glass' : 'glasses'}` : 'Tap + for each glass'}</span></p>
              <button aria-label="One glass less" disabled={!day.water} onClick={() => act.water(date, day.water - 1)}>−</button>
              <button aria-label="One more glass" disabled={day.water >= 30} onClick={() => act.water(date, day.water + 1)}>+</button>
            </div>
          </section>
        )}

        {isToday && !finished && (
          <section className={styles.training}>
            <h2>When do you train today?</h2>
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

/** The two weeks as a row of small rings: each fills as the day's meals are logged. */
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
              <span data-tier={chargeOf(d.meals) ?? undefined} style={{ '--eaten': d.meals.filter(charges).length / d.meals.length } as React.CSSProperties}><b>{Number(d.date.slice(8))}</b></span>
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
