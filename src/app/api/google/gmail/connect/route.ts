import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { gmailAuthUrl, gmailConfigured } from '@/lib/gmail';

export const runtime = 'nodejs';

// Coach-only: starts "Connect Gmail" (Google sign-in, drafts permission only).
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL('/login', req.url));
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (!gmailConfigured()) return NextResponse.redirect(new URL('/coach/meal-plans?gmail=not-configured', req.url));

  const state = crypto.randomUUID();
  (await cookies()).set('gmail_oauth_state', state, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/api/google/gmail' });
  return NextResponse.redirect(gmailAuthUrl(new URL(req.url).origin, state));
}
