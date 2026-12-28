import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { maltaToday } from '@/lib/clientPlan/week';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';
import { branchFrom, shopDetailsFrom, STATUSES } from '@/lib/shops/directory';

export const runtime = 'nodejs';

const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;

// Coach-only: the shop directory, and the shops whose prices show on Vitality plan pages.
// { action: 'add', name, kind } | { action: 'details', shop, ... } | { action: 'live', shop, live }
// | { action: 'prices', shop, rows } | { action: 'branch', shop, id?, ... } | { action: 'hide', id, hidden }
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
      const { error } = await admin.from('shops').insert({ id, name, kind: b.kind === 'minimarket' ? 'minimarket' : 'supermarket' });
      if (error?.code === '23505') return no('That shop is already on the list.');
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'hide' && typeof b.id === 'string' && typeof b.hidden === 'boolean') {
      const { error } = await admin.from('shop_branches').update({ hidden: b.hidden, edited: true, updated_at: new Date().toISOString() }).eq('id', b.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    const { data: shop } = await admin.from('shops').select('id, status, live').eq('id', String(b.shop ?? '')).maybeSingle();
    if (!shop) return no('That shop isn’t on the list.');
    if (b.action === 'details') {
      const d = shopDetailsFrom(b);
      if (typeof d === 'string') return no(d);
      if (shop.live && d.status !== 'agreed') return no(`Clients can see this shop's prices. Switch that off first, then change it from ${STATUSES.agreed}.`);
      const { error } = await admin.from('shops').update(d).eq('id', shop.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'branch') {
      const d = branchFrom(b);
      if (typeof d === 'string') return no(d);
      const row = { ...d, checked_on: maltaToday(), edited: true, updated_at: new Date().toISOString() };
      const { error } = typeof b.id === 'string'
        ? await admin.from('shop_branches').update(row).eq('id', b.id).eq('shop_id', shop.id)
        : await admin.from('shop_branches').insert({ ...row, key: `coach:${crypto.randomUUID()}`, shop_id: shop.id });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'live' && typeof b.live === 'boolean') {
      if (b.live && shop.status !== 'agreed') return no('Mark this shop as Agreed in the shop list first.');
      const { error } = await admin.from('shops').update({ live: b.live }).eq('id', shop.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'prices' && Array.isArray(b.rows) && b.rows.length && b.rows.length <= 500) {
      const rows = b.rows as { foodId?: unknown; product?: unknown; packG?: unknown; cents?: unknown; byWeight?: unknown }[];
      const ok = rows.every((r) => typeof r.foodId === 'string' && INGREDIENT_BY_ID.has(r.foodId) && typeof r.product === 'string' && r.product.length >= 1 && r.product.length <= 120 && int(r.packG, 50_000) && int(r.cents, 100_000));
      if (!ok || new Set(rows.map((r) => `${r.foodId}|${r.product}`)).size !== rows.length) return no('Some lines aren’t complete, or the same product is ticked twice for one food.');
      const now = new Date().toISOString();
      const { error } = await admin.from('shop_products').upsert(rows.map((r) => ({
        shop_id: shop.id, ingredient_id: r.foodId as string, name: r.product as string, pack_g: r.packG as number, price_cents: r.cents as number, by_weight: r.byWeight === true, checked_on: maltaToday(), updated_at: now,
      })), { onConflict: 'shop_id,ingredient_id,name' });
      if (error) throw error;
      // A new list replaces every brand it had before for these foods, so an old price can't linger as the cheapest.
      const { error: oldError } = await admin.from('shop_products').delete().eq('shop_id', shop.id).in('ingredient_id', [...new Set(rows.map((r) => r.foodId as string))]).lt('updated_at', now);
      if (oldError) throw oldError;
      return NextResponse.json({ ok: true, saved: rows.length });
    }
    return no('Unknown action');
  } catch (err) {
    console.error('shop prices failed', err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: 'That didn’t save. Try again.' }, { status: 500 });
  }
}
