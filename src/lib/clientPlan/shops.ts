// Shops for the plan page: the public directory, and prices from shops that are
// switched on. Server-only.
import type { PublicBranch } from '@/lib/shops/near';
import type { createAdminClient } from '@/lib/supabase/admin';
import { allBands, type Bands } from './foodCosts';
import { PRICE_DAYS, type ClientShop } from './shopping';
import { plusDays } from './week';

export async function pricesFor(admin: ReturnType<typeof createAdminClient>, ingredientIds: string[], today: string, brands: unknown = {}): Promise<ClientShop[]> {
  const { data: shops, error } = await admin.from('shops').select('id, name').eq('live', true).order('name');
  if (error) throw error;
  if (!shops.length || !ingredientIds.length) return [];
  const chosen = (brands ?? {}) as Record<string, Record<string, string> | undefined>;
  // A single answer holds at most 1,000 rows.
  const all = await Promise.all(shops.map(async (s): Promise<ClientShop> => {
    const data = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error: e } = await admin.from('shop_products').select('ingredient_id, name, pack_g, price_cents, by_weight, checked_on').eq('shop_id', s.id).in('ingredient_id', ingredientIds).gte('checked_on', plusDays(today, -PRICE_DAYS)).order('ingredient_id').order('name').range(from, from + 999);
      if (e) throw e;
      data.push(...page);
      if (page.length < 1000) break;
    }
    return { id: s.id, name: s.name, picked: chosen[s.id] ?? {}, prices: data.map((p) => ({ id: p.ingredient_id, name: p.name, packG: p.pack_g, cents: p.price_cents, byWeight: p.by_weight, checked: p.checked_on })) };
  }));
  return all.filter((s) => s.prices.length);
}

/** What each food usually costs, with the coach's changes. */
export async function foodBands(admin: ReturnType<typeof createAdminClient>): Promise<Bands> {
  const { data, error } = await admin.from('food_costs').select('ingredient_id, band');
  if (error) throw error;
  return allBands(data);
}

/** Every branch clients may see. Only public facts: never our notes, contacts or where we are with a shop. */
export async function publicBranches(admin: ReturnType<typeof createAdminClient>): Promise<PublicBranch[]> {
  const { data: shops, error } = await admin.from('shops').select('id, name, kind');
  if (error) throw error;
  const names = new Map(shops.map((s) => [s.id, s]));
  const out: PublicBranch[] = [];
  // One answer holds at most 1,000 rows.
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await admin.from('shop_branches').select('id, shop_id, name, address, town, lat, lng, hours, confirmed, from_osm').eq('hidden', false).order('id').range(from, from + 999);
    if (e) throw e;
    for (const b of data) {
      const s = names.get(b.shop_id)!;
      out.push({ id: b.id, shop: s.id, shopName: s.name, kind: s.kind === 'minimarket' ? 'minimarket' : 'supermarket', name: b.name, address: b.address, town: b.town, at: b.lat === null || b.lng === null ? null : [b.lat, b.lng], hours: b.hours, confirmed: b.confirmed, osm: b.from_osm });
    }
    if (data.length < 1000) return out;
  }
}
