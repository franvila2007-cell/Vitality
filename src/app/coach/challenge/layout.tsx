import { redirect } from 'next/navigation';

// The 8-Week Challenge inbox was removed (Nov 2026). The sign-ups and check-ins are still in the
// database — delete this file to bring the inbox pages back.
export default function ChallengeInboxRemoved() {
  redirect('/coach');
}
