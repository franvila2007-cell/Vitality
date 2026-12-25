import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import ShopDirectory, { type DirectoryBranch } from '@/components/coach/ShopDirectory';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Shops · Vitality' };

// Every supermarket and mini market in Malta and Gozo, for Vitality meal plans.
// Coach-role guard lives in coach/layout.tsx.
export default async function ShopsPage() {
  const admin = createAdminClient();
  const { data: shops, error } = await admin.from('shops').select('id, name, kind, status, live, website, online_shop, contact_email, contact_phone, contact_note').order('name');
  if (error) throw error;
  // One answer holds at most 1,000 rows.
  const branches: DirectoryBranch[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await admin.from('shop_branches').select('id, shop_id, name, address, town, island, lat, lng, hours, sources, confirmed, checked_on, from_osm, hidden, note').order('key').range(from, from + 999);
    if (e) throw e;
    branches.push(...data);
    if (data.length < 1000) break;
  }
  return (
    <div className="max-w-3xl mx-auto px-4 py-6 page-fade-in">
      <Link href="/coach/v-plans" className="text-2xs text-neutral-500 hover:underline">← V Plans</Link>
      <Link href="/coach/shop-prices" className="ml-4 text-2xs font-medium text-brand-dark hover:underline">Shop prices →</Link>
      <h1 className="mt-2 text-h1 font-semibold">Shops in Malta and Gozo</h1>
      <p className="mb-5 text-sm text-neutral-500">For Vitality meal plans. Only you see this page.</p>
      <ShopDirectory shops={shops} branches={branches} />
      {branches.some((b) => b.from_osm) && (
        <p className="mt-6 text-2xs text-neutral-500">Some places and opening hours are from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OpenStreetMap contributors</a>, under the Open Database Licence.</p>
      )}
    </div>
  );
}
