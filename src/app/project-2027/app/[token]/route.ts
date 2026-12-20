import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { destinationFor, memberIdFromToken } from '@/lib/project2027/appAccess';
import { APP_URL } from '@/lib/shareLinks';

// The link in the welcome email. It never expires: when it is opened we make a
// fresh one-time sign-up link and send them straight on to it (or to the login
// page if they have already set their password).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = memberIdFromToken(decodeURIComponent(token));
  const to = id ? await destinationFor(createAdminClient(), id).catch(() => `${APP_URL}/login`) : `${APP_URL}/login`;
  const res = NextResponse.redirect(to);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
