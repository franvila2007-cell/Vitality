import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { PACKAGES } from '@/lib/crm/constants';

// Who can book calls in the app: 1-1 coaching clients (a CRM package of
// 3 months / 6 months / 1 year) — not meal-plan clients — unless the coach has
// set it explicitly for that client (client_booking_access), which always wins.
// A client who stopped part-way (crm_contacts.stopped_on) no longer books calls
// by default — they keep only the Academy (see academy.ts).
//
// The coach can also cap the calls: "1 call" or "2 calls". Those count the calls
// the client books themselves from the moment the cap was set (a cancelled call
// gives the call back; moving one doesn't use another).

const ONE_TO_ONE: string[] = PACKAGES.filter((p) => p.kind === 'coaching').map((p) => p.key);

export type BookingAccess = {
  allowed: boolean;
  source: 'coach' | 'package' | 'none';
  package: string | null;
  /** the coach's cap on calls (null = no cap) */
  callLimit: number | null;
  /** calls still to book under the cap (null = no cap) */
  callsLeft: number | null;
};

export async function bookingAccess(db: SupabaseClient<Database>, clientId: string): Promise<BookingAccess> {
  const [{ data: override }, { data: contact }] = await Promise.all([
    db.from('client_booking_access').select('allowed, call_limit, call_limit_since').eq('client_id', clientId).maybeSingle(),
    db.from('crm_contacts').select('package, stopped_on').eq('client_id', clientId).maybeSingle(),
  ]);
  const pkg = contact?.package ?? null;
  const byPackage = pkg !== null && ONE_TO_ONE.includes(pkg) && !contact?.stopped_on;
  const explicit = override?.allowed ?? null;
  const allowed = explicit ?? byPackage;
  const source: BookingAccess['source'] = explicit !== null ? 'coach' : byPackage ? 'package' : 'none';

  const callLimit = allowed && override?.call_limit != null ? override.call_limit : null;
  let callsLeft: number | null = null;
  if (callLimit !== null) {
    const { count } = await db.from('coach_calls').select('id', { count: 'exact', head: true })
      .eq('client_id', clientId).eq('booked_by', 'client').in('status', ['scheduled', 'done', 'no_show'])
      .gte('created_at', override?.call_limit_since ?? '1970-01-01');
    callsLeft = Math.max(0, callLimit - (count ?? 0));
  }
  return { allowed, source, package: pkg, callLimit, callsLeft };
}
