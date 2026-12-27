import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { openPlan } from '@/lib/clientPlan/server';
import { publicBranches } from '@/lib/clientPlan/shops';

export const runtime = 'nodejs';

// Every shop branch clients may see, for someone with a working plan link. The
// phone works out what's near: no position is ever sent here.
export async function GET(_req: Request, ctx: RouteContext<'/api/plan/[token]/shops'>) {
  const { token } = await ctx.params;
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  try {
    const admin = createAdminClient();
    if (!(await openPlan(admin, token))) return NextResponse.json({ error: 'closed' }, { status: 404, headers });
    return NextResponse.json({ branches: await publicBranches(admin) }, { headers: { ...headers, 'Cache-Control': 'private, max-age=3600' } });
  } catch (err) {
    console.error('client plan shops failed', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json({ error: 'failed' }, { status: 500, headers });
  }
}
