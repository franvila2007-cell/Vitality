import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { EMAIL_RE } from '@/lib/project2027/config';

// Public: the check-in's first screen asks "is this email a Project 2027
// member?". Answers yes/no and nothing else about the member.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  const admin = createAdminClient();
  const { data } = await admin.from('p2027_members').select('id').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  return NextResponse.json({ found: !!data });
}
