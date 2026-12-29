import { useState } from 'react';
import { prepFor, type PrepMeal } from '@/lib/clientPlan/prep';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { dayName, plusDays } from '@/lib/clientPlan/week';
import { amount, Icon, Photo } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

/** Cook once, relax for two days: worked out from the meals on tomorrow and the day after. */
export default function MealPrep({ plan, act }: { plan: ClientPlan; act: PlanActions }) {
  const { ahead, chop, fresh, twice } = prepFor(plan);
  // Ticks are for today's session only, so they stay on this phone.
  const store = `plan-prep-${plan.today}`;
  const [done, setDone] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(store) ?? '[]'); } catch { return []; } });
  const tick = (id: string) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
    setDone(next);
    try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* private browsing: ticks last until the page closes */ }
  };
  const day = (d: string) => (d === plusDays(plan.today, 1) ? 'tomorrow' : dayName(d));
  const when = (ms: PrepMeal[]) => ms.map((m) => `${day(m.day)}’s ${m.slot}`).join(' and ').replace(/^./, (c) => c.toUpperCase());
  const jobs = [...ahead.map((a) => a.recipe.key), ...chop.map((c) => c.id)];
  const left = jobs.filter((j) => !done.includes(j)).length;
  const Tick = ({ id, label }: { id: string; label: string }) => <button className={styles.prepTick} role="checkbox" aria-checked={done.includes(id)} aria-label={label} onClick={() => tick(id)}><i><Icon name="tick" /></i></button>;

  return (
    <div className={styles.prep}>
      <h1>Prep once, <em>relax for two days.</em></h1>
      <p className={styles.lead}>{!jobs.length ? 'Nothing to prepare. Your next two days are best made fresh.' : left ? `${left} ${left === 1 ? 'job' : 'jobs'} today and your next two days are easier.` : 'All done. Your next two days just got easy.'}</p>

      {ahead.length > 0 && (
        <section>
          <h2>1. Cook <em>and box</em></h2>
          <ul>
            {ahead.map(({ recipe, meals }) => (
              <li key={recipe.key} data-done={done.includes(recipe.key)}>
                <span className={styles.mini}><i><Photo recipe={recipe} sizes="96px" /></i></span>
                <span><strong>{recipe.name}</strong><small>{when(meals)}{meals.length > 1 && `. Make ${meals.length} portions`}</small><button className={styles.link} onClick={() => act.open({ type: 'view', recipeKey: recipe.key })}>See the recipe</button></span>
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
                <b>{amount(c.grams)}</b>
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
