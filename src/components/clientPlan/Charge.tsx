import Image from 'next/image';
import { answered, chargedDays, chargeOf, type ChargeTier } from '@/lib/clientPlan/charge';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { TIER_META } from '@/lib/ranking';
import styles from './plan.module.css';

// Vitto and the tier names are the app's own. What earns each tier here is in lib/clientPlan/charge.ts.
const LINES: Record<ChargeTier, string> = {
  spark: 'First meal logged. Good start.',
  charged: 'Powered up. This day counts.',
  vital: 'Every meal logged. Full power.',
};
const Vitto = ({ tier, size }: { tier: ChargeTier; size: number }) => <Image src={TIER_META[tier].vitto} alt="" width={size * 2} height={size * 2} loading="eager" />;

/** How charged the day is, and the week so far. */
export function ChargeCard({ plan, date }: { plan: ClientPlan; date: string }) {
  const { meals } = plan.days.find((d) => d.date === date)!;
  const tier = chargeOf(meals);
  // A day gone by with nothing logged says nothing about it.
  if (date > plan.today || (!tier && date !== plan.today)) return null;
  return (
    <section className={styles.charge} data-tier={tier ?? undefined} aria-label="Daily charge">
      {tier && <Vitto tier={tier} size={76} />}
      <div>
        {tier && <h2>{TIER_META[tier].label}</h2>}
        <p>{tier ? LINES[tier] : meals.every(answered) ? 'Tomorrow starts fresh.' : 'Log your first meal to start charging.'}</p>
        <p><b>{chargedDays(plan.days.slice(0, 7))} of 7</b> days charged this week</p>
      </div>
    </section>
  );
}

/** Pops up for a moment when a new tier is reached. */
export function Cheer({ tier }: { tier: ChargeTier | null }) {
  return (
    <div className={styles.cheer} role="status">
      {tier && <div key={tier} data-tier={tier}><Vitto tier={tier} size={72} /><p><b>{TIER_META[tier].label}</b>{LINES[tier]}</p></div>}
    </div>
  );
}
