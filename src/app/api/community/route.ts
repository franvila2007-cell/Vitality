import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { answerText } from '@/lib/assessment/questions';
import { parseFormSubmission } from '@/lib/assessment/submit';
import { COMMUNITY_SECTION, scoresFrom } from '@/lib/community/questions';

// Public (no login): the free community check-up. Saved with the service-role key
// (the table has no public policy) after the answers are re-validated.
export async function POST(req: Request) {
  const parsed = await parseFormSubmission(req, [COMMUNITY_SECTION]);
  if ('response' in parsed) return parsed.response;
  const { submissionId, clean } = parsed;

  const { error } = await createAdminClient().from('community_checkins').upsert(
    {
      submission_id: submissionId,
      first_name: (clean.first_name as string).trim(),
      last_name: (clean.last_name as string).trim(),
      email: (clean.email as string).trim().toLowerCase(),
      scores: scoresFrom(clean),
      answers: { goal: answerText(clean.goal), struggle: clean.struggle as string, message: (clean.message as string) ?? '' },
    },
    { onConflict: 'submission_id', ignoreDuplicates: true },
  );
  if (error) {
    console.error('community check-up insert failed', error.code);
    return NextResponse.json({ error: "We couldn't save your check-up. Please try again in a moment." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
