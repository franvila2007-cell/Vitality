import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { approvePlan, choosePhoto, editRecipeText, loadPlan, redoPlan, refindPhotos, ReviewError, swapRecipe, unapprovePlan, uploadPhoto } from '@/lib/mealPlan/review';
import type { PhotoOption } from '@/lib/mealPlan/photos';
import { hasClientPage } from '@/lib/mealPlan/brands';
import { updatePortions } from '@/lib/clientPlan/adjust';
import { turnLinkOff, turnLinkOn } from '@/lib/clientPlan/server';
import { kickWorker } from '@/lib/mealPlan/worker';

export const runtime = 'nodejs';
// Swapping a recipe writes a new one and finds its photo (a minute or two).
export const maxDuration = 300;

// Coach-only actions from the meal-plan review screen.
// JSON body: { action: 'approve' | 'unapprove' | 'redo' | 'refind' | 'photo' | 'recipe' | 'text' | 'link_on' | 'link_off' | 'portions', recipe?, option?, name?, method? }
// Multipart body (photo upload): recipe, file.
export async function POST(req: Request, { params }: { params: Promise<{ planId: string }> }) {
  const { planId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const admin = createAdminClient();
  const appUrl = new URL(req.url).origin;
  try {
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      const recipe = String(form.get('recipe') ?? '');
      if (!(file instanceof File) || !recipe) return NextResponse.json({ error: 'Missing photo or recipe' }, { status: 400 });
      const issues = await uploadPhoto(admin, planId, recipe, file);
      return NextResponse.json({ ok: true, issues });
    }
    const body = (await req.json().catch(() => ({}))) as { action?: string; recipe?: string; option?: PhotoOption; name?: string; method?: string; kcal?: number };
    switch (body.action) {
      case 'approve': await approvePlan(admin, planId, user.id, appUrl); return NextResponse.json({ ok: true });
      case 'refind': return NextResponse.json({ ok: true, issues: await refindPhotos(admin, planId) });
      case 'redo': {
        const newPlanId = await redoPlan(admin, planId);
        await kickWorker(appUrl);
        return NextResponse.json({ ok: true, planId: newPlanId });
      }
      case 'unapprove': await unapprovePlan(admin, planId); return NextResponse.json({ ok: true });
      case 'link_on':
      case 'link_off': {
        const { plan, request } = await loadPlan(admin, planId);
        if (body.action === 'link_off') await turnLinkOff(admin, plan.request_id);
        else if (!hasClientPage(request?.source)) throw new ReviewError('Private pages are for Vitality plans only');
        else if (!plan.approved_at) throw new ReviewError('Approve the plan first');
        else await turnLinkOn(admin, plan.request_id);
        return NextResponse.json({ ok: true });
      }
      case 'portions': await updatePortions(admin, planId, Number(body.kcal)); return NextResponse.json({ ok: true });
      case 'photo':
        if (!body.recipe || !body.option) break;
        return NextResponse.json({ ok: true, issues: await choosePhoto(admin, planId, body.recipe, body.option) });
      case 'recipe':
        if (!body.recipe) break;
        return NextResponse.json({ ok: true, issues: await swapRecipe(admin, planId, body.recipe) });
      case 'text':
        if (!body.recipe) break;
        return NextResponse.json({ ok: true, issues: await editRecipeText(admin, planId, body.recipe, { name: body.name, method: body.method }) });
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!(err instanceof ReviewError)) console.error('meal plan review action failed', { planId, message });
    return NextResponse.json({ error: message }, { status: err instanceof ReviewError ? 400 : 500 });
  }
}
