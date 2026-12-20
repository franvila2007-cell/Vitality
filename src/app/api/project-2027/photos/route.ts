import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { EMAIL_RE, PHOTO_BUCKET, PHOTO_SLOTS, UUID_RE } from '@/lib/project2027/config';

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };

// Public: one-off signed upload links for progress photos, so the browser
// uploads straight into the private bucket. Paths are
// <onboarding|checkin>/<submissionId>/<front|side|back>.<ext>; the submit
// routes only accept paths of that exact shape for the same submission.
// Check-in photos are only handed out to a known member (matched by email).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { kind?: unknown; submissionId?: unknown; email?: unknown; files?: unknown } | null;
  const kind = body?.kind === 'checkin' ? 'checkin' : body?.kind === 'onboarding' ? 'onboarding' : null;
  const submissionId = typeof body?.submissionId === 'string' ? body.submissionId.toLowerCase() : '';
  const files = Array.isArray(body?.files) ? (body.files as { slot?: unknown; type?: unknown }[]) : [];
  if (!kind || !UUID_RE.test(submissionId) || files.length === 0 || files.length > PHOTO_SLOTS.length) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const admin = createAdminClient();
  if (kind === 'checkin') {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    const { data: member } = await admin.from('p2027_members').select('id').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
    if (!member) return NextResponse.json({ error: "We couldn't find that email." }, { status: 404 });
  }
  const seen = new Set<string>();
  const uploads = [];
  for (const f of files) {
    const slot = PHOTO_SLOTS.find((s) => s === f.slot);
    const ext = typeof f.type === 'string' ? EXT[f.type] : undefined;
    if (!slot || !ext || seen.has(slot)) return NextResponse.json({ error: 'Please upload JPG, PNG or HEIC photos.' }, { status: 400 });
    seen.add(slot);
    const path = `${kind}/${submissionId}/${slot}.${ext}`;
    const { data, error } = await admin.storage.from(PHOTO_BUCKET).createSignedUploadUrl(path, { upsert: true });
    if (error || !data) {
      console.error('project 2027 photo upload url failed');
      return NextResponse.json({ error: "We couldn't prepare your photo upload. Please try again." }, { status: 500 });
    }
    uploads.push({ slot, path, token: data.token });
  }
  return NextResponse.json({ uploads });
}
