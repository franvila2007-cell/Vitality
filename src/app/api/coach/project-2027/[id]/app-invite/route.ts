import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { setUpApp } from '@/lib/project2027/appAccess';

// Coach-only: (re)creates a Project 2027 member's app account if it's missing and
// emails them the app link again.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'coach') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { data: member } = await supabase.from('p2027_members').select('id').eq('id', id).maybeSingle();
  if (!member) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const result = await setUpApp(createAdminClient(), id);
  return NextResponse.json(result, { status: result.status === 'not_sent' ? 400 : 200 });
}
