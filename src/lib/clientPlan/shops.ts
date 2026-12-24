// Prices for the plan page, from shops that are switched on. Server-only.
import type { createAdminClient } from '@/lib/supabase/admin';
import { PRICE_DAYS, type ClientShop } from './shopping';
import { plusDays } from './week';

export async function pricesFor(admin: ReturnType<typeof createAdminClient>, ingredientIds: string[], today: string): Promise<ClientShop[]> {
  const { data: shops, error } = await admin.from('shops').select('id, name').eq('live', true).order('name');
  if (error) throw error;
  if (!shops.length || !ingredientIds.length) return [];
  // One request per shop: a single answer holds at most 1,000 rows.
  const all = await Promise.all(shops.map(async (s): Promise<ClientShop> => {
    const { data, error: e } = await admin.from('shop_products').select('ingredient_id, name, pack_g, price_cents, by_weight, checked_on').eq('shop_id', s.id).in('ingredient_id', ingredientIds).gte('checked_on', plusDays(today, -PRICE_DAYS));
    if (e) throw e;
    return { id: s.id, name: s.name, prices: data.map((p) => ({ id: p.ingredient_id, name: p.name, packG: p.pack_g, cents: p.price_cents, byWeight: p.by_weight, checked: p.checked_on })) };
  }));
  return all.filter((s) => s.prices.length);
}
