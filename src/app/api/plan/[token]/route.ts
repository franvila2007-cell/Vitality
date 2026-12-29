import { after, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { makeKitchenRecipes } from '@/lib/clientPlan/kitchenRuns';
import { openPlan, PlanSaveError, savePlanAction } from '@/lib/clientPlan/server';

export const runtime = 'nodejs';
// Kitchen recipes are written after the answer is sent, and take a minute or two.
export const maxDuration = 300;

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
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  try {
    const open = await openPlan(admin, token);
    if (!open) return reply({ error: 'closed' }, 404);
    const started = await savePlanAction(admin, open, await req.json().catch(() => null));
    if (started && 'read' in started) return reply(started.read);
    if (started) after(() => Promise.all(started.kitchenRuns.map((id) => makeKitchenRecipes(admin, id, { deadline }))));
    return reply({ ok: true });
  } catch (err) {
    if (err instanceof PlanSaveError) return reply({ error: err.message }, 400);
    console.error('client plan save failed', err instanceof Error ? err.message : 'unknown');
    return reply({ error: 'failed' }, 500);
  }
}
