import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Inter } from 'next/font/google';
import { createAdminClient } from '@/lib/supabase/admin';
import { openPlan } from '@/lib/clientPlan/server';
import PlanApp from '@/components/clientPlan/PlanApp';
import PlanClosed from '@/components/clientPlan/PlanClosed';

export const dynamic = 'force-dynamic';

// Keeping it on the home screen opens this client's own link, not the coaching app.
export async function generateMetadata({ params }: PageProps<'/plan/[token]'>): Promise<Metadata> {
  return { ...metadata, manifest: `/plan/${(await params).token}/manifest.webmanifest` };
}
export const viewport: Viewport = { themeColor: '#ffffff', viewportFit: 'cover' };

// The address is a secret and the page is personal: keep it out of search
// engines, and never pass the address on to another site.
const metadata: Metadata = {
  title: 'Your meal plan',
  description: 'Your meals, recipes and week.',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'My plan' },
  openGraph: { title: 'Your meal plan', description: 'Your meals, recipes and week.', images: [] },
  twitter: { card: 'summary', title: 'Your meal plan', description: 'Your meals, recipes and week.', images: [] },
};

// The same typeface as vitalitymalta.com
const text = Inter({ subsets: ['latin'], variable: '--plan-text' });

export default async function ClientPlanPage({ params }: PageProps<'/plan/[token]'>) {
  const { token } = await params;
  const open = await openPlan(createAdminClient(), token);
  if (!open) return <PlanClosed className={text.variable} />;
  return <PlanApp token={token} initial={open.plan} welcome={!(await cookies()).has('plan-welcomed')} className={text.variable} />;
}
