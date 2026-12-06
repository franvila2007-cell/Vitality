import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { renderPdf, ReviewError } from '@/lib/mealPlan/review';

export const runtime = 'nodejs';
export const maxDuration = 120;

// Coach-only: the plan's PDF exactly as the client will get it, made fresh.
// ?download=1 saves it instead of opening it in the browser.
export async function GET(req: Request, { params }: { params: Promise<{ planId: string }> }) {
  const { planId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const url = new URL(req.url);
  try {
    const { pdf, fileName } = await renderPdf(createAdminClient(), planId, url.origin);
    return new Response(Buffer.from(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${url.searchParams.get('download') ? 'attachment' : 'inline'}; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('meal plan pdf failed', { planId, message });
    return NextResponse.json({ error: message }, { status: err instanceof ReviewError ? 404 : 500 });
  }
}
