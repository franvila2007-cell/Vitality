import { useState } from 'react';
import { COOK_TIMES, COOKING, COOKING_LEVELS, TIME } from '@/lib/mealPlan/cooking';
import { euro, plateCost } from '@/lib/clientPlan/shopping';
import { canMake, GROUPS, KITCHEN_MIN_FOODS, type ClientMeal, type ClientPlan, type ClientRecipe } from '@/lib/clientPlan/plan';
import { plusDays, shortDate } from '@/lib/clientPlan/week';
import MealPrep from './MealPrep';
import { Icon, num, Photo } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

const GROUP_KEYS = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

const Card = ({ recipe: r, cost, onOpen }: { recipe: ClientRecipe; cost: number | null; onOpen: () => void }) => (
  <button className={styles.dishCard} onClick={onOpen}>
    <span><Photo recipe={r} sizes="(min-width: 600px) 340px, 88vw" tag /></span>
    <strong>{r.name}</strong>
    <small>{r.minutes !== null && `About ${r.minutes} min, `}{num(r.kcal)} kcal, {r.protein} g protein{cost !== null && `, about ${euro(cost)}`}</small>
    {r.kitchen ? <small data-buy={r.kitchen.toBuy.length > 0}>{r.kitchen.toBuy.length ? `To buy: ${r.kitchen.toBuy.join(' and ')}` : r.kitchen.listed.length ? 'At home or on your shopping list' : 'You have everything'}</small> : <small>From your plan</small>}
  </button>
);

/** What they always have and love, and recipes made from it. */
export default function Kitchen({ plan, first, act }: { plan: ClientPlan; /** the meal on the table now */ first: ClientMeal['slot'] | 'every'; act: PlanActions }) {
  const { kitchen } = plan;
  const [slot, setSlot] = useState<ClientMeal['slot'] | 'every'>(first);
  const [prep, setPrep] = useState(false);
  const [more, setMore] = useState<string[]>([]);
  const shop = plan.shops.find((s) => s.id === plan.shopId) ?? null;
  const made = plan.recipes.filter((r) => r.kitchen);
  const earlier = made.filter((r) => !r.kitchen!.latest && r.rating !== 'love').slice(0, 12);
  const loved = plan.recipes.filter((r) => r.rating === 'love');
  const card = (r: ClientRecipe) => <Card key={r.key} recipe={r} cost={shop && plateCost(shop, r)} onOpen={() => act.open({ type: 'view', recipeKey: r.key })} />;
  const foods = kitchen.foods;
  const { making } = kitchen;
  // With options still on screen, it's said next to them instead.
  const failed = kitchen.failed.filter((m) => !made.some((r) => r.slot === m && r.kitchen!.latest));
  const busy = slot === 'every' ? making.length > 0 : making.includes(slot);
  const asks = slot === 'every' ? plan.slots.length : 1;
  const enough = kitchen.have.length >= KITCHEN_MIN_FOODS;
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
      <div className={styles.choose} role="group" aria-label="My kitchen">
        <button aria-pressed={!prep} onClick={() => setPrep(false)}>My recipes</button><button aria-pressed={prep} onClick={() => setPrep(true)}>Meal prep</button>
      </div>
      {prep ? <MealPrep plan={plan} act={act} /> : (<>
      <p className={styles.eyebrow}>My kitchen</p>
      <h1>What’s always <em>at home?</em></h1>
      <p className={styles.lead}>Tick what you usually have. We’ll write four healthy options for each meal from it and your shopping list, to fit your plan{plan.area.budget === 'low' || plan.area.budget === 'medium' ? ' and your budget' : ''}.</p>

      {plan.slots.map(({ slot: m, label }) => {
        const options = made.filter((r) => r.slot === m && r.kitchen!.latest);
        if (!options.length && !making.includes(m)) return null;
        return (
          <section key={m} className={styles.made} aria-label={`${label} options`}>
            <h2>{label} <em>options</em></h2>
            {making.includes(m)
              ? <p role="status" className={styles.hint}>Writing 4 new ones now. It takes a minute or two.</p>
              : <>
                  <div>{options.map(card)}</div>
                  {kitchen.failed.includes(m) && <p role="status" className={styles.hint}>We couldn’t write good new ones this time. These are your last options.</p>}
                  {canMake(kitchen) && kitchen.left > 0 && <button className={styles.refresh} onClick={() => act.fresh([m])}><Icon name="refresh" />Refresh {m}</button>}
                </>}
          </section>
        );
      })}
      {loved.length > 0 && (
        <section className={styles.made} aria-label="Your favourites">
          <h2>Your <em>favourites</em></h2>
          <div>{loved.map(card)}</div>
        </section>
      )}
      {earlier.length > 0 && (
        <details className={`${styles.made} ${styles.earlier}`}>
          <summary>Earlier options ({earlier.length})</summary>
          <div>{earlier.map(card)}</div>
        </details>
      )}

      <section className={styles.level} aria-labelledby="cooking-level">
        <h2 id="cooking-level">How do you like <em>your meals?</em></h2>
        <div role="group" aria-labelledby="cooking-level">
          {COOKING_LEVELS.map((l) => <button key={l} aria-pressed={kitchen.cooking === l} onClick={() => act.cooking(l)}>{COOKING[l].label}</button>)}
        </div>
        <p aria-live="polite">{COOKING[kitchen.cooking].about}</p>
        <h3 id="cooking-time">How long do you have?</h3>
        <div role="group" aria-labelledby="cooking-time" data-time>
          {COOK_TIMES.map((t) => <button key={t} aria-pressed={kitchen.time === t} onClick={() => act.time(kitchen.time === t ? 'any' : t)}>{TIME[t].label}</button>)}
        </div>
        <p aria-live="polite">{kitchen.time === 'any' ? 'Any time. Pick one to keep your cooking to it.' : 'Chopping included. Tap again for any time.'}</p>
      </section>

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

      <div className={styles.make} data-rest={made.some((r) => r.kitchen!.latest) && !making.length}>
        {making.length > 0 && (
          <div role="status" className={styles.writing}>
            <b><i /><i /><i /></b>
            <p><strong>Writing your {making.length === plan.slots.length && making.length > 1 ? 'meal' : making.join(' and ')} options</strong>It takes a minute or two. You can look around, or close this and come back.</p>
          </div>
        )}
        {making.length < plan.slots.length && (
          <>
            {failed.length > 0 && <p role="status" className={styles.hint}>We couldn’t write a good {failed.join(' or ')} from these foods. Add a few more and try again.</p>}
            {plan.slots.length > 1 && (
              <div role="group" aria-label="Which meal?">
                {([{ slot: 'every', label: 'All' }, ...plan.slots] as const).map((s) => <button key={s.slot} aria-pressed={slot === s.slot} onClick={() => setSlot(s.slot)}>{s.label}</button>)}
              </div>
            )}
            <div className={styles.acts}>
              <button className={styles.primary} disabled={!canMake(kitchen) || kitchen.left < asks || busy} onClick={() => act.make(slot === 'every' ? plan.slots.map((s) => s.slot) : [slot])}>{slot === 'every' ? 'Make 4 options for every meal' : `Make 4 ${slot} options`}</button>
            </div>
            <p aria-live="polite">
              {!kitchen.left ? 'That’s all the new recipes for now. Come back tomorrow.'
                : kitchen.left < asks ? 'You have a few new recipes left today. Pick one meal.'
                : !enough ? `Pick ${KITCHEN_MIN_FOODS - kitchen.have.length} more to start.`
                : !canMake(kitchen) ? 'Add something with protein, like eggs, fish, meat or beans.'
                : `${kitchen.have.length} foods at home, ${COOKING[kitchen.cooking].label.toLowerCase()} cooking${kitchen.time === 'any' ? '' : `, ${TIME[kitchen.time].label}`}`}
            </p>
          </>
        )}
      </div>
      </>)}
    </div>
  );
}
