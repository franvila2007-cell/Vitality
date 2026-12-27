import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Refreshes the Supabase session cookie on every request (required by
// @supabase/ssr) and gates the two route groups by role: signed-out users
// get bounced to /login, clients can't reach /coach, and a client hitting
// /coach (or vice versa) gets redirected to their own home instead of a 403 —
// there's no public sign-up page, so anyone with a session is either the one
// coach account or one of Francesco's invited clients.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const path = request.nextUrl.pathname;
  // /assessment, /ironbodyfit-meal-plans, /vitality-meal-plan, /join and
  // /challenge/intake (+ their
  // submit endpoints, and /v-plan, the old link that redirects) are forms
  // sent as plain links — to brand new clients, IronBodyFit members and
  // Vitality clients — fully public, so skip the Supabase auth round-trip.
  if (
    path.startsWith('/assessment') || path.startsWith('/api/assessment') ||
    path.startsWith('/ironbodyfit-meal-plans') || path.startsWith('/api/meal-plan') ||
    path.startsWith('/vitality-meal-plan') || path.startsWith('/v-plan') || path.startsWith('/api/v-plan') ||
    path.startsWith('/join') || path.startsWith('/api/join') ||
    // A client's private meal plan (the secret token in the address is checked by the page and its endpoint).
    path.startsWith('/plan/') || path.startsWith('/api/plan/') ||
    // Free community check-in (public link) + its endpoint.
    path.startsWith('/community') || path.startsWith('/api/community') ||
    path.startsWith('/challenge') || path.startsWith('/api/challenge') ||
    // Project 2027 onboarding, weekly check-in and terms (public links) + their endpoints.
    path.startsWith('/project-2027') || path.startsWith('/reinvention') || path.startsWith('/api/project-2027') ||
    // Background worker for automated meal plans — takes no input, returns only counts.
    path.startsWith('/api/meal-plans/worker') ||
    path.startsWith('/api/meal-plans/drafts') ||
    // Call-reminder worker: called by the database every 15 min; takes no input, returns counts only.
    path === '/api/booking/reminders' ||
    // Google Calendar sync worker: called by the database every 5 min; takes no input, returns counts only.
    path === '/api/booking/google-sync' ||
    // Micronutrient backfill worker: called by the database every 10 min; takes no input, returns counts only.
    path === '/api/vitto/backfill' ||
    // Coach calendar feed (Google Calendar "From URL"): authenticated by the secret token in the path.
    path.startsWith('/api/calendar/') ||
    // Link-preview image: WhatsApp / Instagram fetch it signed out.
    path.startsWith('/opengraph-image') || path.startsWith('/twitter-image')
  ) return response;

  const { data: { user } } = await supabase.auth.getUser();
  // /auth/* (invite/magic-link callback + set-password) must stay reachable
  // both signed-out (callback exchanges the link for a session) and
  // signed-in (set-password runs right after that exchange) — only /login
  // itself should bounce an already-signed-in user away. /api/auth/* must
  // stay reachable signed-out too — /api/auth/set-session is literally how
  // the very first session gets established, so gating it on `user` already
  // existing is a chicken-and-egg lockout (it 302s to /login, which only
  // accepts GET, turning the POST into a 405).
  const isPublicRoute = path.startsWith('/login') || path.startsWith('/auth') || path.startsWith('/api/auth');
  const isLoginRoute = path.startsWith('/login');
  const isCoachRoute = path.startsWith('/coach');

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  if (user && isLoginRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  if (user && isCoachRoute) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (profile?.role !== 'coach') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
