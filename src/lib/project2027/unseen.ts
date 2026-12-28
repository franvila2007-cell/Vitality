import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/** Onboarding forms and weekly check-ins no coach has opened yet (the red number on the menu). Null if it couldn't be read. */
export async function countUnseen(supabase: SupabaseClient<Database>): Promise<number | null> {
  const count = { count: 'exact', head: true } as const;
  const [members, checkins] = await Promise.all([
    supabase.from('p2027_members').select('id', count).is('seen_at', null),
    supabase.from('p2027_checkins').select('id', count).is('seen_at', null),
  ]);
  if (members.error || checkins.error) return null;
  return (members.count ?? 0) + (checkins.count ?? 0);
}

/** Fired in the browser after forms are marked as opened, so the menu number updates straight away. */
export const SEEN_EVENT = 'p2027-seen';
