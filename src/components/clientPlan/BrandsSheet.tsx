import { packs } from '@/lib/clientPlan/buy';
import { brandsOf, euro, type ClientShop, type ShoppingItem } from '@/lib/clientPlan/shopping';
import { num, CloseButton, Sheet } from './parts';
import styles from './plan.module.css';

const size = (g: number) => (g >= 1000 ? `${Math.round(g / 10) / 100} kg` : `${num(g)} g`);
const packSize = (g: number, n: number) => (n > 1 ? `${n} packs of ${size(g)}` : `${size(g)} pack`);

/** What each brand of one food costs, shop by shop. The cheapest for the amount they need counts until they pick another. */
export default function BrandsSheet({ item, shops, shopId, onPick, onClose }: { item: ShoppingItem; shops: ClientShop[]; /** their shop comes first */ shopId: string | null; onPick: (shop: string, name: string | null) => void; onClose: () => void }) {
  const rows = brandsOf(shops, item.id, item.grams ?? 0).sort((a, b) => Number(b.shop.id === shopId) - Number(a.shop.id === shopId));
  return (
    <Sheet label={`Prices for ${item.name}`} onClose={onClose} className={`${styles.swaps} ${styles.brands}`}>
      <CloseButton onClick={onClose} />
      <div>
        <h2>{item.name.replace(/^./, (c) => c.toUpperCase())}</h2>
        <p className={styles.lead}>You need about {num(item.grams ?? 0)} g this week. This is what each brand would cost you.</p>
        {rows.map(({ shop, used, brands }) => (
          <section key={shop.id} aria-label={shop.name}>
            <h3>{shop.name}</h3>
            <ul>
              {brands.map(({ p, pay, perKg }, i) => (
                <li key={p.name}>
                  <button aria-pressed={p === used} onClick={() => onPick(shop.id, i === 0 ? null : p.name)}>
                    <span><b>{p.name}</b><small>{p.byWeight ? 'Sold loose' : packSize(p.packG, packs(item.grams ?? 0, p.packG))}, {euro(perKg)} a kilo</small></span>
                    <strong>{euro(pay)}{i === 0 && brands.length > 1 && <small>Lowest</small>}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className={styles.note}>Prices come from the shops and can change.</p>
      </div>
      <div className={`${styles.acts} ${styles.recipeActs}`}><button className={styles.primary} onClick={onClose}>Back to my list</button></div>
    </Sheet>
  );
}
