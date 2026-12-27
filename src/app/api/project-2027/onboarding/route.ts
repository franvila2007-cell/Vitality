import { NextResponse, after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { answerText } from '@/lib/assessment/questions';
import { parseFormSubmission } from '@/lib/assessment/submit';
import { ONBOARDING_SECTIONS } from '@/lib/project2027/questions';
import { PHOTO_SLOTS } from '@/lib/project2027/config';
import { setUpApp } from '@/lib/project2027/appAccess';

// Public (no login): a new Project 2027 member fills in their onboarding right
// after paying. Answers are re-validated against the question schema, then
// saved with the service-role key (p2027_members has no public policy).
// Health answers are never logged: failures log the error code only.
export async function POST(req: Request) {
  const parsed = await parseFormSubmission(req, ONBOARDING_SECTIONS);
  if ('response' in parsed) return parsed.response;
  const { submissionId, clean, body } = parsed;

  const s = (k: string) => (typeof clean[k] === 'string' ? (clean[k] as string) : null);
  const n = (k: string) => (s(k) !== null ? Number(s(k)) : null);
  const photoRe = new RegExp(`^onboarding/${submissionId.toLowerCase()}/(${PHOTO_SLOTS.join('|')})\\.(jpg|png|webp|heic|heif)$`);
  const photoPaths = Array.isArray(body.photoPaths)
    ? body.photoPaths.filter((p): p is string => typeof p === 'string' && photoRe.test(p)).slice(0, PHOTO_SLOTS.length)
    : [];
  const restrictive = s('restrictive_eating') === 'Yes' ? 'yes' : s('restrictive_eating') === 'No' ? 'no' : 'discuss';
  const now = new Date().toISOString();

  const admin = createAdminClient();
  const { data: saved, error } = await admin.from('p2027_members').insert({
    submission_id: submissionId.toLowerCase(),
    first_name: s('first_name')!,
    last_name: s('last_name')!,
    email: s('email')!.toLowerCase(),
    whatsapp: s('whatsapp')!,
    age: n('age')!,
    gender: s('gender')!,
    height_cm: n('height_cm')!,
    weight_kg: n('weight_kg')!,
    waist_cm: n('waist_cm'),
    photo_paths: photoPaths,
    main_goal: answerText(clean.main_goal),
    main_goal_other: s('main_goal_other'),
    agreed_goal: s('agreed_goal')!,
    why_it_matters: s('why_it_matters')!,
    job: s('job')!,
    work_hours: s('work_hours')!,
    training_days: s('training_days')!,
    training_type: s('training_type'),
    avg_steps: n('avg_steps') !== null ? Math.round(n('avg_steps')!) : null,
    sleep_hours: n('sleep_hours')!,
    stress: n('stress')!,
    meals_per_day: s('meals_per_day')!,
    foods_love: s('foods_love'),
    foods_avoid: s('foods_avoid'),
    dietary_choices: Array.isArray(clean.dietary_choices) ? clean.dietary_choices : [],
    cooking_ability: s('cooking_ability')!,
    eating_out_per_week: s('eating_out_per_week')!,
    alcohol_per_week: s('alcohol_per_week')!,
    health_notes: s('health_notes')!,
    restrictive_eating: restrictive,
    appetite_medication: s('appetite_medication') === 'Yes',
    terms_agreed_at: now,
    health_consent_at: now,
  }).select('id').single();

  if (error) {
    // 23505 = already saved: a double-submit, or this email is already a member.
    // Keep the first record (never let a public form overwrite someone's data).
    if (error.code === '23505') return NextResponse.json({ ok: true });
    console.error('project 2027 onboarding insert failed', error.code);
    return NextResponse.json({ error: "We couldn't save your onboarding. Please try again in a moment." }, { status: 500 });
  }
  // After the thank-you: give them the Vitality app (account + welcome email). Can't fail the form.
  after(() => setUpApp(admin, saved.id));
  return NextResponse.json({ ok: true });
}
