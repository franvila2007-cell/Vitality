import { useState } from 'react';
import { GROUPS, KITCHEN_MIN_FOODS, type ClientMeal, type ClientPlan, type ClientRecipe } from '@/lib/clientPlan/plan';
import { plusDays, shortDate } from '@/lib/clientPlan/week';
import { Icon, num, Photo } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

const GROUP_KEYS = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

const Card = ({ recipe: r, onOpen }: { recipe: ClientRecipe; onOpen: () => void }) => (
  <button className={styles.dishCard} onClick={onOpen}>
    <span><Photo recipe={r} sizes="(min-width: 600px) 340px, 88vw" /></span>
    <strong>{r.name}</strong>
    <small>{num(r.kcal)} kcal, {r.protein} g protein</small>
    <small data-buy={r.kitchen!.toBuy.length > 0}>{r.kitchen!.toBuy.length ? `To buy: ${r.kitchen!.toBuy.join(' and ')}` : 'You have everything'}</small>
  </button>
);

/** What they always have and love, and recipes made from it. */
export default function Kitchen({ plan, first, act }: { plan: ClientPlan; /** the meal on the table now */ first: ClientMeal['slot']; act: PlanActions }) {
  const { kitchen } = plan;
  const [slot, setSlot] = useState(kitchen.making ?? first);
  const [more, setMore] = useState<string[]>([]);
  const made = plan.recipes.filter((r) => r.kitchen);
  const foods = kitchen.foods;
  const enough = kitchen.have.length >= KITCHEN_MIN_FOODS;
  const protein = foods.some((f) => f.protein && kitchen.have.includes(f.key));
  const labelOf = (s: ClientMeal['slot']) => plan.slots.find((x) => x.slot === s)!.label;
  const old = kitchen.updated && kitchen.updated <= plusDays(plan.today, -7);

  // Off, at home, loved, off again.
  const tap = (key: string) => {
    const [home, loved] = [kitchen.have.includes(key), kitchen.love.includes(key)];
    act.kitchen(
      loved ? kitchen.have.filter((k) => k !== key) : home ? kitchen.have : [...kitchen.have, key],
      loved ? kitchen.love.filter((k) => k !== key) : home ? [...kitchen.love, key] : kitchen.love,
    );
  };

  return (
    <div className={styles.section}>
      <p className={styles.eyebrow}>My kitchen</p>
      <h1>What’s always <em>at home?</em></h1>
      <p className={styles.lead}>Tick what you usually have. We’ll write healthy recipes from it that fit your plan{plan.area.budget === 'low' || plan.area.budget === 'medium' ? ' and your budget' : ''}.</p>

      {made.length > 0 && !kitchen.making && (
        <section className={styles.made}>
          <h2>Made from <em>your kitchen</em></h2>
          <div>{made.slice(0, 9).map((r) => <Card key={r.key} recipe={r} onOpen={() => act.open({ type: 'view', recipeKey: r.key })} />)}</div>
        </section>
      )}

      <p className={styles.legend}>
        <span><i><Icon name="tick" /></i>Tap once: at home</span>
        <span data-love><i><Icon name="heart" /></i>Tap again: you love it</span>
      </p>
      {!kitchen.updated && kitchen.have.length > 0 && <p className={styles.hint}>We’ve started with the foods you told us you like. Tap any you don’t keep at home until it’s empty.</p>}
      {old && <p className={styles.hint}>You last changed this on {shortDate(kitchen.updated!)}. Is it still right?</p>}

      {GROUP_KEYS.map((g) => {
        const all = foods.filter((f) => f.group === g);
        if (!all.length) return null;
        const open = more.includes(g);
        const shown = all.filter((f) => open || f.common || kitchen.have.includes(f.key));
        return (
          <section key={g} className={styles.foods} aria-label={GROUPS[g]}>
            <h3>{GROUPS[g]}</h3>
            <div>
              {shown.map((f) => {
                const state = kitchen.love.includes(f.key) ? 'love' : kitchen.have.includes(f.key) ? 'home' : 'off';
                return (
                  <button key={f.key} data-state={state} aria-label={`${f.name}: ${state === 'love' ? 'at home and you love it' : state === 'home' ? 'at home' : 'not ticked'}`} onClick={() => tap(f.key)}>
                    {state !== 'off' && <Icon name={state === 'love' ? 'heart' : 'tick'} />}{f.name}
                  </button>
                );
              })}
              {shown.length < all.length && <button className={styles.more} onClick={() => setMore([...more, g])}><Icon name="plus" />More</button>}
            </div>
          </section>
        );
      })}
      <p className={styles.note}>We take salt and pepper as given.</p>

      <div className={styles.make}>
        {kitchen.making ? (
          <div role="status" className={styles.writing}>
            <b><i /><i /><i /></b>
            <p><strong>Writing your {kitchen.making} recipes</strong>It can take a couple of minutes. You can look around, or close this and come back.</p>
          </div>
        ) : (
          <>
            {kitchen.failed && <p role="status" className={styles.hint}>We couldn’t write a good {kitchen.failed} from these foods. Add a few more and try again.</p>}
            {plan.slots.length > 1 && (
              <div role="group" aria-label="Which meal?">
                {plan.slots.map((s) => <button key={s.slot} aria-pressed={slot === s.slot} onClick={() => setSlot(s.slot)}>{s.label}</button>)}
              </div>
            )}
            <div className={styles.acts}>
              <button className={styles.primary} disabled={!enough || !protein || !kitchen.left} onClick={() => act.make(slot)}>Make my {labelOf(slot).toLowerCase()} recipes</button>
            </div>
            <p aria-live="polite">
              {!kitchen.left ? 'That’s all the new recipes for now. Come back tomorrow.'
                : !enough ? `Pick ${KITCHEN_MIN_FOODS - kitchen.have.length} more to start.`
                : !protein ? 'Add something with protein, like eggs, fish, meat or beans.'
                : `${kitchen.have.length} foods at home`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
