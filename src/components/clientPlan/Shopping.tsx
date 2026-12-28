import { useState } from 'react';
import { shopAmount, shopNeed } from '@/lib/clientPlan/buy';
import { budgetSwaps, LEVELS } from '@/lib/clientPlan/budget';
import { GROUPS, type ClientPlan } from '@/lib/clientPlan/plan';
import { basket, compareShops, euro, plateCost, productFor, shoppingList, shoppingWeek, type ShoppingItem } from '@/lib/clientPlan/shopping';
import { mondayOf, plusDays, shortDate } from '@/lib/clientPlan/week';
import type { Point } from '@/lib/shops/near';
import AreaForm from './AreaForm';
import NearShops from './NearShops';
import { Icon, num, Photo } from './parts';
import type { PlanActions } from './PlanApp';
import styles from './plan.module.css';

const GROUP_KEYS = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

/** The week's shopping, ticked off as it goes in the basket, with real prices where a shop gave us them. */
export default function Shopping({ plan, act, url, here }: { plan: ClientPlan; act: PlanActions; url: string; /** where they stand, when they shared it */ here: Point | null }) {
  const thisWeek = mondayOf(plan.today);
  const [week, setWeek] = useState(() => shoppingWeek(plan.today));
  // Already ticking things off when they open this: the list comes first, the shops after it.
  const [inShop] = useState(() => plan.bought.some((b) => b.startsWith(week)));
  const list = shoppingList(plan, week);
  const home = plan.kitchen.updated ? list.filter((i) => plan.kitchen.have.includes(i.food)) : [];
  const buy = list.filter((i) => !home.includes(i));
  const got = (i: ShoppingItem) => plan.bought.includes(`${week}|${i.id}`);
  const left = buy.filter((i) => !got(i)).length;

  const shop = plan.shops.find((s) => s.id === plan.shopId) ?? null;
  const cost = shop && basket(shop, buy);
  const compare = compareShops(plan.shops, buy);
  const cheap = shop ? plan.recipes.flatMap((r) => { const c = plateCost(shop, r); return c === null ? [] : [{ r, c }]; }).sort((a, b) => a.c - b.c).slice(0, 3) : [];
  const share = `Shopping list\n\n${GROUP_KEYS.flatMap((g) => { const items = buy.filter((i) => i.group === g && !got(i)); return items.length ? [`${GROUPS[g]}\n${items.map((i) => `- ${i.name}: ${shopAmount(i)}`).join('\n')}`] : []; }).join('\n\n')}`;

  const { town, budget, euro: weekly } = plan.area;
  const swaps = town ? budgetSwaps(plan, week, budget, shop) : [];

  const near = town && <NearShops key={budget} url={url} town={town} here={here} basket={new Map(compare?.rows.map((r) => [r.shop.id, r.cents]))} cheapestFirst={budget === 'low'} />;

  const row = (i: ShoppingItem) => {
    const price = i.grams === null ? undefined : shop ? productFor(shop, i.id, i.grams) : undefined;
    const brands = i.grams === null ? 0 : plan.shops.reduce((n, s) => n + s.prices.filter((p) => p.id === i.id).length, 0);
    const need = shopNeed(i);
    return (
      <li key={i.id}>
        <button role="checkbox" aria-checked={got(i)} onClick={() => act.buy(week, i.id, !got(i))}>
          <i>{got(i) && <Icon name="tick" />}</i>
          <span>{i.name}{price && <small>{price.name}</small>}{need && <small>{need}</small>}</span>
          <b>{shopAmount(i, price && !price.byWeight ? price.packG : undefined)}{price && <small>{euro(basket(shop!, [i]).cents)}</small>}</b>
        </button>
        {brands > 1 && <button className={styles.brandsLink} onClick={() => act.open({ type: 'brands', week, ingredient: i.id })} aria-label={`Compare ${brands} prices for ${i.name}`}>Compare {brands} prices<Icon name="right" /></button>}
      </li>
    );
  };

  return (
    <div className={styles.section}>
      <p className={styles.eyebrow}>Shopping</p>
      <h1>{list.length && !left ? <>All in <em>the basket.</em></> : <>Your list, <em>already written.</em></>}</h1>
      {!town && <p className={styles.lead}>Everything for {week === thisWeek ? 'the rest of this week' : `the week of ${shortDate(week)}`}, for one person. Swap a meal and it changes too.</p>}

      {!town ? (
        <section className={styles.areaCard} aria-label="Your town and budget">
          <h2>Find shops <em>near you</em></h2>
          <AreaForm area={plan.area} button="Find my shops" onSave={act.area} />
        </section>
      ) : (
        <>
          <button className={styles.areaBar} onClick={() => act.open({ type: 'area' })}>
            <Icon name="pin" /><span><b>{town}</b>{weekly !== null ? `€${weekly} a week` : budget === 'any' ? 'Any budget' : `${LEVELS[budget!]} budget`}</span><i>Change</i>
          </button>
          {!inShop && near}
          {swaps.length > 0 && (
            <button className={styles.fit} onClick={() => act.open({ type: 'swaps', week })}>
              <span><b>{swaps.length === 1 ? 'One meal could cost less' : `${swaps.length} meals could cost less`}</b>See cheaper dishes from your own plan</span><Icon name="right" />
            </button>
          )}
        </>
      )}

      <div className={styles.choose} role="group" aria-label="Week">
        <button aria-pressed={week === thisWeek} onClick={() => setWeek(thisWeek)}>This week</button>
        <button aria-pressed={week !== thisWeek} onClick={() => setWeek(plusDays(thisWeek, 7))}>Next week</button>
      </div>

      {shop && cost && cost.priced.length > 0 && (
        <section className={styles.till} aria-label="What it costs">
          {plan.shops.length > 1 && (
            <div role="group" aria-label="Shop">{plan.shops.map((s) => <button key={s.id} aria-pressed={s.id === shop.id} onClick={() => act.shop(s.id)}>{s.name}</button>)}</div>
          )}
          <p><strong>{euro(cost.cents)}</strong>at {shop.name}, buying whole packs{weekly !== null && `. Your budget is €${weekly} a week`}</p>
          <small>
            {cost.missing.length > 0 && `${cost.missing.length} ${cost.missing.length === 1 ? 'food has' : 'foods have'} no price yet and ${cost.missing.length === 1 ? 'isn’t' : 'aren’t'} counted. `}
            Prices from {shortDate(cost.checked!)}{'. '}They can change in the shop.
          </small>
          {compare && (
            <div className={styles.compare}>
              <p>The same {compare.same} foods in each shop</p>
              <ul>{compare.rows.map(({ shop: s, cents }, i) => <li key={s.id} data-best={i === 0 && cents < compare.rows[1].cents}><span>{s.name}</span><b>{euro(cents)}</b></li>)}</ul>
            </div>
          )}
        </section>
      )}

      {!list.length && <p className={styles.hint}>Nothing left to buy for {week === thisWeek ? 'this week' : 'next week'}.</p>}
      {GROUP_KEYS.map((g) => {
        const items = buy.filter((i) => i.group === g);
        return items.length > 0 && <section key={g} className={styles.list} aria-label={GROUPS[g]}><h3>{GROUPS[g]}</h3><ul>{items.map(row)}</ul></section>;
      })}
      {home.length > 0 && (
        <section className={styles.list} data-home aria-label="Probably at home">
          <h3>Probably at home</h3>
          <p className={styles.note}>You ticked these in My kitchen. Check you have enough.</p>
          <ul>{home.map(row)}</ul>
        </section>
      )}
      {left > 0 && (
        <div className={styles.acts}>
          <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">Share the list on WhatsApp</a>
        </div>
      )}

      {inShop && near}
      {cheap.length > 0 && (
        <section className={styles.made}>
          <h2>Best value <em>at {shop!.name}</em></h2>
          <div>
            {cheap.map(({ r, c }) => (
              <button key={r.key} className={styles.dishCard} onClick={() => act.open({ type: 'view', recipeKey: r.key })}>
                <span><Photo recipe={r} sizes="(min-width: 600px) 340px, 88vw" /></span>
                <strong>{r.name}</strong>
                <small>{plan.slots.find((s) => s.slot === r.slot)!.label}, {num(r.kcal)} kcal</small>
                <small>About {euro(c)} a plate</small>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
