import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cleanSubmission, type Answers } from '@/lib/assessment/questions';
import { CHECKIN_SECTIONS } from '@/lib/project2027/questions';
import { EMAIL_RE, P2027_WEEKS, PHOTO_SLOTS, PHOTO_WEEKS, UUID_RE } from '@/lib/project2027/config';

// Public (no login): the Sunday check-in. The member is matched by email on the
// server (never trusted from the browser), answers are re-validated against the
// schema and saved with the service-role key (p2027_checkins has no public policy).
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: 'Submission too large.' }, { status: 413 });
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }

  // Honeypot: bots get a fake success.
  if (typeof body.company === 'string' && body.company.trim() !== '') return NextResponse.json({ ok: true });

  const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const submissionId = str(body.submissionId).toLowerCase();
  const email = str(body.email, 254).toLowerCase();
  const week = Number(body.week);
  if (!UUID_RE.test(submissionId) || !EMAIL_RE.test(email) || !Number.isInteger(week) || week < 1 || week > P2027_WEEKS) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: member } = await admin.from('p2027_members').select('id').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  if (!member) return NextResponse.json({ error: "We couldn't find that email. Use the one you signed up with.", code: 'no_member' }, { status: 404 });

  const answers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? (body.answers as Answers) : {};
  const { clean, errors, firstErrorSection } = cleanSubmission(CHECKIN_SECTIONS, answers);
  if (firstErrorSection !== -1) return NextResponse.json({ error: 'Some answers need a quick look.', errors, section: firstErrorSection }, { status: 422 });

  const photoRe = new RegExp(`^checkin/${submissionId}/(${PHOTO_SLOTS.join('|')})\\.(jpg|png|webp|heic|heif)$`);
  const photoPaths = PHOTO_WEEKS.includes(week) && Array.isArray(body.photoPaths)
    ? body.photoPaths.filter((p): p is string => typeof p === 'string' && photoRe.test(p)).slice(0, PHOTO_SLOTS.length)
    : [];

  const num = (k: string) => (typeof clean[k] === 'string' ? Number(clean[k]) : null);
  const text = (k: string) => (typeof clean[k] === 'string' ? (clean[k] as string) : null);
  const { error } = await admin.from('p2027_checkins').upsert({
    submission_id: submissionId,
    member_id: member.id,
    week_number: week,
    weight_kg: num('weight_kg')!,
    waist_cm: num('waist_cm'),
    avg_steps: Math.round(num('avg_steps')!),
    sessions_completed: num('sessions_completed')!,
    days_food_logged: num('days_food_logged')!,
    sleep_quality: num('sleep_quality')!,
    energy: num('energy')!,
    hunger: num('hunger')!,
    stress: num('stress')!,
    biggest_win: text('biggest_win')!,
    biggest_struggle: text('biggest_struggle')!,
    need_from_francesco: text('need_from_francesco'),
    photo_paths: photoPaths,
  }, { onConflict: 'submission_id', ignoreDuplicates: true });
  if (error) {
    console.error('project 2027 check-in insert failed', error.code);
    return NextResponse.json({ error: "We couldn't save your check-in. Please try again in a moment. Your answers are still here." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
