import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isBand } from '@/lib/clientPlan/foodCosts';
import { INGREDIENT_BY_ID } from '@/lib/mealPlan/nutrition';

export const runtime = 'nodejs';

// Coach-only: what a food usually costs. { food, band }
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof b.food !== 'string' || !INGREDIENT_BY_ID.has(b.food) || !isBand(b.band)) return NextResponse.json({ error: 'That can’t be saved.' }, { status: 400 });
  const { error } = await createAdminClient().from('food_costs').upsert({ ingredient_id: b.food, band: b.band, updated_at: new Date().toISOString() }, { onConflict: 'ingredient_id' });
  if (error) {
    console.error('food cost failed', error.message);
    return NextResponse.json({ error: 'That didn’t save. Try again.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
