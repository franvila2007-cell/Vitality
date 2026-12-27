import { useEffect, useState } from 'react';
import { euro } from '@/lib/clientPlan/shopping';
import { awayText, directionsUrl, openNow, shopsNear, type NearShop, type Point, type PublicBranch } from '@/lib/shops/near';

import styles from './plan.module.css';

const FIRST = 3;

/** The shops closest to the client. Distances are worked out here, on their phone. */
export default function NearShops({ url, town, here, basket, cheapestFirst }: {
  url: string; town: string; here: Point | null;
  /** cents for the same foods in each shop that shares its prices */ basket: Map<string, number>; cheapestFirst: boolean;
}) {
  const [branches, setBranches] = useState<PublicBranch[] | 'failed' | null>(null);
  const [more, setMore] = useState(false);
  const [cheapest, setCheapest] = useState(cheapestFirst);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let on = true;
    fetch(`${url}/shops`, { signal: AbortSignal.timeout(15_000) }).then((r) => (r.ok ? r.json() : Promise.reject())).then((b) => { if (on) setBranches(b.branches); }, () => { if (on) setBranches('failed'); });
    return () => { on = false; };
  }, [url, tries]);

  const near = Array.isArray(branches) ? shopsNear(branches, town, here) : [];
  const big = near.filter((s) => s.kind === 'supermarket');
  const priced = big.filter((s) => basket.has(s.shop)).sort((a, b) => basket.get(a.shop)! - basket.get(b.shop)!);
  const canSort = priced.length > 1;
  const supermarkets = canSort && cheapest ? [...priced, ...big.filter((s) => !basket.has(s.shop))] : big;
  const small = near.filter((s) => s.kind === 'minimarket').slice(0, 5);

  const row = (s: NearShop) => {
    const hours = openNow(s.hours);
    // "Lidl, Santa Venera", but not "Greens, Greens Supermarket"
    const where = s.name.toLowerCase().includes(s.shopName.toLowerCase()) || ['Malta', 'Gozo'].includes(s.name) ? s.town : s.name;
    return (
      <li key={s.id}>
        <span>
          <strong>{s.shopName}</strong>
          <small>{s.km === null ? awayText(s) : `${awayText(s)}, ${where}`}</small>
          <small><span data-open={hours?.open}>{hours?.text ?? 'Hours not listed'}</span>{!s.confirmed && '. Check first'}</small>
        </span>
        {basket.has(s.shop) && <b>{euro(basket.get(s.shop)!)}</b>}
        <a href={directionsUrl(s)} target="_blank" rel="noreferrer" aria-label={`Directions to ${s.shopName}, ${where}`}>Directions</a>
      </li>
    );
  };

  return (
    <section className={styles.near} aria-label="Shops near you">
      <h2>Shops <em>near you</em></h2>
      {canSort && (
        <div className={styles.choose} role="group" aria-label="Sort shops">
          <button aria-pressed={!cheapest} onClick={() => setCheapest(false)}>Nearest</button>
          <button aria-pressed={cheapest} onClick={() => setCheapest(true)}>Cheapest</button>
        </div>
      )}
      {branches === null && <p className={styles.note} role="status">Finding your shops</p>}
      {branches === 'failed' && <p className={styles.note} role="status">We couldn’t load the shops. <button className={styles.link} onClick={() => { setBranches(null); setTries(tries + 1); }}>Try again</button></p>}
      {near.length > 0 && (
        <>
          <ul>{supermarkets.slice(0, more ? 8 : FIRST).map(row)}</ul>
          {more && small.length > 0 && <><h3>Small shops for a few things</h3><ul>{small.map(row)}</ul></>}
          {!more && <button className={styles.link} onClick={() => setMore(true)}>See more shops</button>}
          <p className={styles.note}>
            Distances are in a straight line from {here ? 'where you are' : `the middle of ${town}`}. Hours can change on public holidays.
            {near.some((s) => s.osm) && <> Some places from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>.</>}
          </p>
        </>
      )}
    </section>
  );
}
