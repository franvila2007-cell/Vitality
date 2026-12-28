import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import { plain } from '@/lib/clientPlan/foods';
import { PRICE_DAYS } from '@/lib/clientPlan/shopping';
import { maltaToday, plusDays } from '@/lib/clientPlan/week';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';
import { priceSheet } from '@/lib/shops/priceFile';
import ShopPrices, { type ShopRow } from '@/components/coach/ShopPrices';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Shop prices · Vitality' };

// Prices from Maltese shops, for the shopping list on Vitality plan pages.
// Coach-role guard lives in coach/layout.tsx.
export default async function ShopPricesPage() {
  const admin = createAdminClient();
  const { data: shops, error } = await admin.from('shops').select('id, name, live').eq('status', 'agreed').order('name');
  if (error) throw error;
  const fresh = plusDays(maltaToday(), -PRICE_DAYS);
  const rows: ShopRow[] = await Promise.all(shops.map(async (s) => {
    const data: { ingredient_id: string; checked_on: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error: e } = await admin.from('shop_products').select('ingredient_id, checked_on').eq('shop_id', s.id).order('ingredient_id').order('name').range(from, from + 999);
      if (e) throw e;
      data.push(...page);
      if (page.length < 1000) break;
    }
    const now = data.filter((p) => p.checked_on >= fresh);
    const foodsIn = (rows: typeof data) => new Set(rows.map((p) => p.ingredient_id));
    return { ...s, priced: foodsIn(now).size, products: now.length, old: [...foodsIn(data)].filter((id) => !foodsIn(now).has(id)).length, checked: data.map((p) => p.checked_on).sort().at(-1) ?? null };
  }));
  const foods = [...INGREDIENT_BY_ID.values()].map((i) => ({ id: i.id, name: i.name === plain(i.name) ? i.name : `${plain(i.name)}: ${i.name}` })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="max-w-3xl mx-auto px-4 py-6 page-fade-in">
      <Link href="/coach/v-plans" className="text-2xs text-neutral-500 hover:underline">← V Plans</Link>
      <Link href="/coach/shops" className="ml-4 text-2xs font-medium text-brand-dark hover:underline">All shops →</Link>
      <h1 className="mt-2 text-h1 font-semibold">Shop prices</h1>
      <p className="mb-5 text-sm text-neutral-500">Clients see these on their shopping list, with the shop&rsquo;s name and the date. Only add prices a shop has agreed to share. Prices older than {PRICE_DAYS} days stop showing by themselves.</p>
      <ShopPrices shops={rows} foods={foods} sheet={priceSheet()} />
    </div>
  );
}
