import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchBusy } from '@/lib/googleBusy';
import { fetchCalendlyBusy } from '@/lib/calendlyBusy';
import { bookingAccess } from '@/lib/bookingAccess';
import { bookableWeeks, freeSlots, type Avail, type BookingSettings, type Interval } from '@/lib/booking';
import { weekRangeUtc } from '@/lib/calls';
import { addDays } from '@/lib/date';
import type { CoachCallRow } from '@/lib/supabase/database.types';

// Server-side pieces shared by the booking API routes. Clients never touch the
// coach tables directly: they ask these routes, which use the service role.

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** The signed-in, active client (id) — or an error response to return. */
export async function requireClient(opts: { requireAccess?: boolean } = {}): Promise<{ userId: string } | { error: NextResponse }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: json({ error: 'Please sign in again.' }, 401) };
  const { data: p } = await supabase.from('profiles').select('role, archived_at').eq('id', user.id).maybeSingle();
  if (!p || p.role !== 'client' || p.archived_at) return { error: json({ error: 'Booking is for Vitality clients.' }, 403) };
  // Only 1-1 clients (or ones the coach switched on) can book. Cancelling an existing call is always allowed.
  if (opts.requireAccess !== false && !(await bookingAccess(createAdminClient(), user.id)).allowed) {
    return { error: json({ error: 'Booking calls is for 1-1 coaching clients. Message Francesco if you’d like a call.', code: 'not_eligible' }, 403) };
  }
  return { userId: user.id };
}

export async function requireCoach(): Promise<{ error: NextResponse } | { userId: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: json({ error: 'unauthorized' }, 401) };
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (p?.role !== 'coach') return { error: json({ error: 'forbidden' }, 403) };
  return { userId: user.id };
}

export type BookingContext = {
  settings: BookingSettings;
  googleUrls: string[];
  availability: Avail[];
  /** the coach's video room, shown to clients on their booked calls ('' = none) */
  videoLink: string;
};

export async function loadContext(): Promise<BookingContext> {
  const admin = createAdminClient();
  const [{ data: s }, { data: a }] = await Promise.all([
    admin.from('coach_settings').select('google_ical_urls, booking_open_weekday, booking_open_time, booking_enabled, video_link').eq('id', 1).maybeSingle(),
    admin.from('coach_availability').select('weekday, start_time, end_time'),
  ]);
  return {
    settings: { enabled: s?.booking_enabled ?? true, openWeekday: s?.booking_open_weekday ?? 5, openTime: s?.booking_open_time ?? '12:00:00' },
    googleUrls: s?.google_ical_urls ?? [],
    availability: a ?? [],
    videoLink: s?.video_link ?? '',
  };
}

const toInterval = (c: Pick<CoachCallRow, 'starts_at' | 'duration_min'>): Interval => {
  const start = new Date(c.starts_at).getTime();
  return { start, end: start + c.duration_min * 60000 };
};

/**
 * Free slots for the weeks a client may book, plus their own calls.
 * `ignoreCallId` lets a client moving a call treat their current slot as free.
 * Returns `unavailable` when Google can't be read — we'd rather pause booking
 * than risk double-booking the coach.
 */
export async function computeBooking(ctx: BookingContext, userId: string, now = new Date(), ignoreCallId?: string) {
  const admin = createAdminClient();
  const weeks = bookableWeeks(now, ctx.settings);
  const rangeFrom = weekRangeUtc(weeks[0].monday).from;
  const rangeTo = weekRangeUtc(addDays(weeks[1].monday, 0)).to;

  const [callsRes, google, calendly] = await Promise.all([
    admin.from('coach_calls').select('id, client_id, kind, starts_at, duration_min, status').in('status', ['scheduled', 'done']).gte('starts_at', rangeFrom).lt('starts_at', rangeTo),
    ctx.googleUrls.length ? fetchBusy(ctx.googleUrls, new Date(rangeFrom), new Date(rangeTo)) : Promise.resolve({ busy: [] as Interval[], errors: [] as string[], events: 0, allDay: 0 }),
    fetchCalendlyBusy(new Date(rangeFrom), new Date(rangeTo)),
  ]);
  if (callsRes.error) throw new Error('calls');
  // Same rule as Google: if a calendar can't be read, pause booking rather than risk a double booking.
  if (google.errors.length || calendly.error) {
    // Which calendar failed and why (messages never contain the secret links) — shows up in the server logs.
    console.error('[booking] paused:', JSON.stringify({ google: google.errors, calendly: calendly.error ?? null }));
    return { unavailable: true as const };
  }
  const busy = [...google.busy, ...calendly.busy];

  const calls = callsRes.data ?? [];
  const taken = calls.filter((c) => c.id !== ignoreCallId).map(toInterval);
  const mine = calls.filter((c) => c.client_id === userId).map((c) => ({ id: c.id, kind: c.kind as 'check_in' | 'info', starts_at: c.starts_at, duration_min: c.duration_min }));

  const result = weeks.map((w) => ({
    ...w,
    slots: w.open ? freeSlots({ monday: w.monday, now, availability: ctx.availability, taken, busy }) : null,
    mine: mine.filter((c) => c.starts_at >= weekRangeUtc(w.monday).from && c.starts_at < weekRangeUtc(w.monday).to),
  }));
  return { unavailable: false as const, weeks: result, googleConnected: ctx.googleUrls.length > 0 };
}
