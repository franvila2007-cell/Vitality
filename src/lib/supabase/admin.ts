// Service-role Supabase client — bypasses RLS entirely. Only ever import
// this in server-only code (route handlers, server actions) that needs to
// act outside a specific user's session: inviting new clients (auth admin
// API) and seeding foods_global. NEVER expose SUPABASE_SERVICE_ROLE_KEY to
// the client bundle.
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

// Supabase's gateway swaps our secret key for a short-lived token, and about 1
// request in 200 is refused (401, PGRST303) because that token looks a moment too
// new to the database. The request never ran, so sending it again is always safe.
const RETRY_WAITS_MS = [400, 1000, 2000];
export const retryingFetch: typeof fetch = async (input, init) => {
  for (const wait of RETRY_WAITS_MS) {
    const res = await fetch(input, init);
    if (res.status !== 401 || !res.headers.get('proxy-status')?.includes('PGRST303')) return res;
    await new Promise((r) => setTimeout(r, wait));
  }
  return fetch(input, init);
};

export function createAdminClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: retryingFetch } }
  );
}
