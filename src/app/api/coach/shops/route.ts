import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { maltaToday } from '@/lib/clientPlan/week';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';

export const runtime = 'nodejs';

const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;

// Coach-only: the shops whose prices show on Vitality plan pages.
// { action: 'add', name } | { action: 'live', shop, live } | { action: 'prices', shop, rows }
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const no = (error: string) => NextResponse.json({ error }, { status: 400 });
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const admin = createAdminClient();
  try {
    if (b.action === 'add') {
      const name = String(b.name ?? '').replace(/\s+/g, ' ').trim();
      const id = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
      if (name.length < 2 || name.length > 60 || id.length < 2) return no('Type the shop’s name.');
      const { error } = await admin.from('shops').insert({ id, name });
      if (error?.code === '23505') return no('That shop is already on the list.');
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    const { data: shop } = await admin.from('shops').select('id').eq('id', String(b.shop ?? '')).maybeSingle();
    if (!shop) return no('That shop isn’t on the list.');
    if (b.action === 'live' && typeof b.live === 'boolean') {
      const { error } = await admin.from('shops').update({ live: b.live }).eq('id', shop.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'prices' && Array.isArray(b.rows) && b.rows.length && b.rows.length <= 500) {
      const rows = b.rows as { foodId?: unknown; product?: unknown; packG?: unknown; cents?: unknown; byWeight?: unknown }[];
      const ok = rows.every((r) => typeof r.foodId === 'string' && INGREDIENT_BY_ID.has(r.foodId) && typeof r.product === 'string' && r.product.length >= 1 && r.product.length <= 120 && int(r.packG, 50_000) && int(r.cents, 100_000));
      if (!ok || new Set(rows.map((r) => r.foodId)).size !== rows.length) return no('Some lines aren’t complete, or a food is ticked twice.');
      const { error } = await admin.from('shop_products').upsert(rows.map((r) => ({
        shop_id: shop.id, ingredient_id: r.foodId as string, name: r.product as string, pack_g: r.packG as number, price_cents: r.cents as number, by_weight: r.byWeight === true, checked_on: maltaToday(), updated_at: new Date().toISOString(),
      })), { onConflict: 'shop_id,ingredient_id' });
      if (error) throw error;
      return NextResponse.json({ ok: true, saved: rows.length });
    }
    return no('Unknown action');
  } catch (err) {
    console.error('shop prices failed', err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: 'That didn’t save. Try again.' }, { status: 500 });
  }
}
