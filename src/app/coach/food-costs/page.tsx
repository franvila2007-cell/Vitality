import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import FoodCosts from '@/components/coach/FoodCosts';
import { GROUPS } from '@/lib/clientPlan/plan';
import { foodBands } from '@/lib/clientPlan/shops';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Food costs · Vitality' };

// What each food usually costs, so Vitality plan pages can suggest cheaper meals
// before shops share prices. Coach-role guard lives in coach/layout.tsx.
export default async function FoodCostsPage() {
  const bands = await foodBands(createAdminClient());
  const foods = [...INGREDIENT_BY_ID.values()].map((i) => ({ id: i.id, name: i.name, group: GROUPS[i.category] })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="max-w-3xl mx-auto px-4 py-6 page-fade-in">
      <Link href="/coach/v-plans" className="text-2xs text-neutral-500 hover:underline">← V Plans</Link>
      <h1 className="mt-2 text-h1 font-semibold">Food costs</h1>
      <p className="mb-5 text-sm text-neutral-500">How much each food usually costs next to others like it. We use this to suggest cheaper meals to clients on a low or medium budget. Clients never see these labels, and they aren&rsquo;t prices.</p>
      <FoodCosts foods={foods} groups={Object.values(GROUPS)} start={bands} />
    </div>
  );
}
