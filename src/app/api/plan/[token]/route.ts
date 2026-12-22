import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { openPlan, PlanSaveError, savePlanAction } from '@/lib/clientPlan/server';

export const runtime = 'nodejs';

// The client's private plan page saves here. No login: the secret token in the
// address is the key, and it's checked again on every call. Answers never say
// why a link doesn't open.
const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

export async function GET(_req: Request, ctx: RouteContext<'/api/plan/[token]'>) {
  const { token } = await ctx.params;
  try {
    const open = await openPlan(createAdminClient(), token);
    return open ? reply({ plan: open.plan }) : reply({ error: 'closed' }, 404);
  } catch (err) {
    console.error('client plan read failed', err instanceof Error ? err.message : 'unknown');
    return reply({ error: 'failed' }, 500);
  }
}

export async function POST(req: Request, ctx: RouteContext<'/api/plan/[token]'>) {
  const { token } = await ctx.params;
  const admin = createAdminClient();
  try {
    const open = await openPlan(admin, token);
    if (!open) return reply({ error: 'closed' }, 404);
    await savePlanAction(admin, open, await req.json().catch(() => null));
    return reply({ ok: true });
  } catch (err) {
    if (err instanceof PlanSaveError) return reply({ error: err.message }, 400);
    console.error('client plan save failed', err instanceof Error ? err.message : 'unknown');
    return reply({ error: 'failed' }, 500);
  }
}
