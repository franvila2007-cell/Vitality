import { getOut, prepFor, prepJobs, type PrepMeal } from '@/lib/clientPlan/prep';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { dayName, plusDays } from '@/lib/clientPlan/week';
import { PEOPLE, prepKey, ticks, useKept, usePeople } from './onPhone';
import { amount, Icon, Photo } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

/** Cook once, relax for a day or two: worked out from the meals on tomorrow and the day after. */
export default function MealPrep({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const [spanKept, setSpan] = useKept('plan-prep-days');
  const span = spanKept === '1' ? 1 : 2;
  const [people, setPeople] = usePeople();
  const prep = prepFor(plan, span);
  const { ahead, chop, fresh, twice } = prep;
  // Ticks are for today's session only, so they stay on this phone.
  const [kept, keepDone] = useKept(prepKey(plan.today));
  const done = ticks(kept);
  const [at] = useKept(`${prepKey(plan.today)}-at`);
  const tick = (id: string) => keepDone(JSON.stringify(done.includes(id) ? done.filter((x) => x !== id) : [...done, id]));
  const day = (d: string) => (d === plusDays(plan.today, 1) ? 'tomorrow' : dayName(d));
  const when = (ms: PrepMeal[]) => ms.map((m) => `${day(m.day)}’s ${m.slot}`).join(' and ').replace(/^./, (c) => c.toUpperCase());
  const jobs = [...ahead.map((a) => a.recipe.key), ...chop.map((c) => c.id)];
  const left = jobs.filter((j) => !done.includes(j)).length;
  const Tick = ({ id, label }: { id: string; label: string }) => <button className={styles.prepTick} role="checkbox" aria-checked={done.includes(id)} aria-label={label} onClick={() => tick(id)}><i><Icon name="tick" /></i></button>;

  return (
    <div className={styles.prep}>
      <h1>Prep once, <em>{span === 1 ? 'relax tomorrow.' : 'relax for two days.'}</em></h1>
      <p className={styles.lead}>{!jobs.length ? 'Nothing to prepare. These meals are best made fresh.' : left ? `${left} ${left === 1 ? 'thing' : 'things'} to prepare today and ${span === 1 ? 'tomorrow is' : 'your next two days are'} easier.` : 'All done. You just made it easy for yourself.'}</p>
      <div className={styles.prepFor}>
        <div className={styles.choose} role="group" aria-label="Prepare for">
          <button aria-pressed={span === 1} onClick={() => setSpan('1')}>Tomorrow</button><button aria-pressed={span === 2} onClick={() => setSpan('2')}>Next 2 days</button>
        </div>
        <div className={styles.people} role="group" aria-label="How many people">
          <span>For {people} {people === 1 ? 'person' : 'people'}</span>
          <button aria-label="One person less" disabled={people === 1} onClick={() => setPeople(people - 1)}>−</button>
          <button aria-label="One person more" disabled={people === PEOPLE.at(-1)} onClick={() => setPeople(people + 1)}>+</button>
        </div>
      </div>
      {left > 0 && (
        <div className={styles.startPrep}>
          <button className={styles.save} onClick={() => act.open({ type: 'prep', span, at })}>{at && prepJobs(prep).length ? 'Carry on with my prep' : 'Start my prep'}</button>
          <p>One job at a time, with timers. We put them in the best order.</p>
        </div>
      )}
      {jobs.length > 0 && (
        <details className={styles.getOut}>
          <summary>What to get out</summary>
          <ul className={styles.ingredients}>{getOut(prep, people).map((i) => <li key={i.id}><span>{i.name}</span><b>{amount(i.grams)}</b></li>)}</ul>
          {people > 1 && <p className={styles.note}>Your shopping list is for one person, so check you have enough for {people}.</p>}
        </details>
      )}

      {ahead.length > 0 && (
        <section>
          <h2>1. Cook <em>and box</em></h2>
          <ul>
            {ahead.map(({ recipe, meals }) => (
              <li key={recipe.key} data-done={done.includes(recipe.key)}>
                <span className={styles.mini}><i><Photo recipe={recipe} sizes="96px" /></i></span>
                <span><strong>{recipe.name}</strong><small>{when(meals)}{meals.length * people > 1 && `. Make ${meals.length * people} portions`}</small><button className={styles.link} onClick={() => act.open({ type: 'view', recipeKey: recipe.key })}>See the recipe</button></span>
                <Tick id={recipe.key} label={`Cooked ${recipe.name}`} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {twice.length > 0 && (
        <section className={styles.twice}>
          <h2>Cook once, <em>eat twice</em></h2>
          <p>Make double and skip cooking another day. Your shopping list updates by itself.</p>
          {twice.map(({ from, day: d }) => <button key={from.recipe.key} onClick={() => act.swap(d, from.slot, from.recipe.key)}><Icon name="plus" /><span><b>{from.recipe.name}</b>Have it for {from.slot} on {dayName(d)} too</span></button>)}
        </section>
      )}

      {chop.length > 0 && (
        <section>
          <h2>{ahead.length ? '2' : '1'}. Wash <em>and chop</em></h2>
          <ul>
            {chop.map((c) => (
              <li key={c.id} data-done={done.includes(c.id)}>
                <span><strong>{c.name}</strong><small>{when(c.meals)}</small></span>
                <b>{amount(c.grams * people)}</b>
                <Tick id={c.id} label={`Chopped ${c.name}`} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {fresh.length > 0 && (
        <section>
          <h2>Best made <em>on the day</em></h2>
          <ul>{fresh.map((m) => <li key={`${m.day}${m.slot}`}><span><strong>{m.recipe.name}</strong><small>{when([m])}</small></span></li>)}</ul>
        </section>
      )}

      {ahead.length > 0 && (
        <aside className={styles.hint}>
          <strong>Keep it safe</strong>
          <ul><li>Let it cool, then into the fridge within 2 hours. Rice within 1 hour.</li><li>Eat within 48 hours. Anything with rice, the next day.</li><li>Reheat once only, until it’s steaming hot all the way through.</li></ul>
        </aside>
      )}
    </div>
  );
}
