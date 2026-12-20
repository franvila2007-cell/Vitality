import type { MemberSummary } from '@/lib/project2027/stats';

// Red flags on a member: a missed check-in, or an answer other than "no" to the restrictive-eating question.
export default function FlagChips({ r, dueWeek, isSunday }: { r: MemberSummary; dueWeek: number; isSunday: boolean }) {
  return (
    <>
      {r.missedDue && (
        <span className="rounded-full bg-ibf-red px-2 py-0.5 text-3xs font-semibold text-white">
          {isSunday ? `Week ${dueWeek} not in yet` : `Missed week ${dueWeek}`}
        </span>
      )}
      {r.restrictive && (
        <span className="rounded-full bg-ibf-red px-2 py-0.5 text-3xs font-semibold text-white">
          Eating history: {r.member.restrictive_eating === 'yes' ? 'yes' : 'discuss'}
        </span>
      )}
    </>
  );
}
