import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTuesdayInMalta, makeDrafts } from '@/lib/mealPlan/drafts';

export const runtime = 'nodejs';
// Plans changed since their tick get a fresh PDF here (a few seconds each).
export const maxDuration = 300;

// Makes the Gmail drafts of ticked plans. The coach can press "Make the
// drafts now" any day; the Supabase cron job calls this every Tuesday
// morning without a login, which only does anything on a Tuesday.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let coach = false;
  if (user) {
    const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    coach = me?.role === 'coach';
  }
  if (!coach && !isTuesdayInMalta()) return NextResponse.json({ ok: true, skipped: 'Drafts are made on Tuesdays' });
  try {
    const results = await makeDrafts(createAdminClient(), new URL(req.url).origin);
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('meal plan drafts failed', { message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
