import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { freshPixabay } from '@/lib/mealPlan/photos';

export const runtime = 'nodejs';

// A Pixabay photo option on the review screen. Pixabay's image links expire
// after 24 hours, so this looks up a fresh one by id and redirects to it.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const fresh = await freshPixabay(id).catch(() => null);
  if (!fresh) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(fresh.preview, { status: 302, headers: { 'Cache-Control': 'private, max-age=10800' } });
}
