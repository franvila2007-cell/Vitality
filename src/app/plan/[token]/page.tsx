import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import { createAdminClient } from '@/lib/supabase/admin';
import { openPlan } from '@/lib/clientPlan/server';
import { themeVars } from '@/lib/clientPlan/theme';
import PlanApp from '@/components/clientPlan/PlanApp';
import PlanClosed from '@/components/clientPlan/PlanClosed';

export const dynamic = 'force-dynamic';

// The address is a secret and the page is personal: keep it out of search
// engines, and never pass the address on to another site.
export const metadata: Metadata = {
  title: 'Your meal plan',
  description: 'Your meals, recipes and week.',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
  openGraph: { title: 'Your meal plan', description: 'Your meals, recipes and week.', images: [] },
  twitter: { card: 'summary', title: 'Your meal plan', description: 'Your meals, recipes and week.', images: [] },
};

const text = Figtree({ subsets: ['latin'], variable: '--plan-text' });

export default async function ClientPlanPage({ params }: PageProps<'/plan/[token]'>) {
  const { token } = await params;
  const open = await openPlan(createAdminClient(), token);
  if (!open) return <PlanClosed className={text.variable} />;
  return <PlanApp token={token} initial={open.plan} theme={themeVars(open.plan.brand.color)} className={text.variable} />;
}
