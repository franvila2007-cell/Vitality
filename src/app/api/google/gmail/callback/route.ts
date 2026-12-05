import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { connectGmail } from '@/lib/gmail';

export const runtime = 'nodejs';

// Google sends the coach back here after "Connect Gmail".
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/coach/meal-plans?gmail=${q}`, req.url));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL('/login', req.url));
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const jar = await cookies();
  const expected = jar.get('gmail_oauth_state')?.value;
  jar.delete('gmail_oauth_state');
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error')) return back('cancelled');
  if (!code || !expected || url.searchParams.get('state') !== expected) return back('failed');
  try {
    await connectGmail(createAdminClient(), url.origin, code);
    return back('connected');
  } catch (err) {
    console.error('gmail connect failed', { message: err instanceof Error ? err.message : String(err) });
    return back('failed');
  }
}
