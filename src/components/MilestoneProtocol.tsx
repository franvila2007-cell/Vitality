import type { Database } from '@/lib/supabase/database.types';
import { getProjections, type GoalType } from '@/lib/progress';

type ClientProfile = Database['public']['Tables']['client_profiles']['Row'];

// Fractions of the program at which a milestone lands — same shape as the
// original fixed 0/14/21/30/45/60-out-of-60 schedule, but expressed as
// fractions so it scales to each client's actual program_length_days
// instead of assuming everyone is on a 60-day program.
const MILESTONE_FRACTIONS = [0, 0.233, 0.35, 0.5, 0.75, 1] as const;

function weightAtDay(day: number, startWeight: number, projections: number[], periodDays: number): number {
  if (day <= 0) return startWeight;
  const periodIdx = Math.min(projections.length - 1, Math.floor((day - 1) / periodDays));
  const periodStartDay = periodIdx * periodDays;
  const periodStartWeight = periodIdx === 0 ? startWeight : projections[periodIdx - 1];
  const periodEndWeight = projections[periodIdx];
  const t = Math.min(1, Math.max(0, (day - periodStartDay) / periodDays));
  return periodStartWeight + (periodEndWeight - periodStartWeight) * t;
}

// The Vitality Protocol milestone list. Shared by the client's own Milestones
// tab and the coach's read-only preview of it.
export default function MilestoneProtocol({ cp, nowMs }: { cp: ClientProfile; nowMs: number }) {
  const programDays = cp.program_length_days || 60;
  const dayNum = Math.max(1, Math.min(programDays, Math.floor((nowMs - new Date(cp.start_date).getTime()) / 86400000) + 1));
  const goalType = cp.goal_type as GoalType;
  const pace = (cp.pace_config as Record<string, number[]>)?.[goalType] || [1.5, 1.5, 1.5, 1.5, 1.5, 1.5];
  const projections = getProjections(cp.start_weight, goalType, pace);
  const periodDays = programDays / pace.length;
  const totalChange = Math.abs(cp.goal_weight - cp.start_weight);
  const verb = goalType === 'lose' ? 'Losing' : 'Gaining';

  // Joined before a goal weight was set (or before day 1): don't show "0kg to lose, 100% of the way".
  const noGoal = totalChange === 0;
  const notStarted = nowMs < new Date(cp.start_date).getTime();

  const milestones = MILESTONE_FRACTIONS.map((frac, i) => {
    const day = Math.max(0, Math.round(programDays * frac));
    const rawWeight = frac >= 1 ? cp.goal_weight : weightAtDay(day, cp.start_weight, projections, periodDays);
    // pace_config is a generic default pace, not tuned to this client's
    // actual goal delta — it can project past the goal before the program
    // even ends, so clamp toward the goal rather than showing >100%.
    const clampedWeight = goalType === 'lose' ? Math.max(rawWeight, cp.goal_weight) : Math.min(rawWeight, cp.goal_weight);
    const targetWeight = Math.round(clampedWeight * 10) / 10;
    const changeSoFar = Math.min(totalChange, Math.abs(targetWeight - cp.start_weight));
    const pctToGoal = totalChange > 0 ? Math.min(100, Math.round((changeSoFar / totalChange) * 100)) : 100;

    let label: string;
    if (i === 0) label = `Program starts — ${cp.start_weight}kg`;
    else if (noGoal) label = ['', 'Habits should be sticking', 'First real progress check', 'Halfway checkpoint', 'Final stretch', 'Finish line'][i];
    else if (frac >= 1) label = `Reach your goal — ${cp.goal_weight}kg`;
    else if (i === 1) label = `Habits should be sticking — aiming for ~${targetWeight}kg`;
    else if (i === 2) label = `First real progress check — ~${targetWeight}kg (${pctToGoal}% of the way)`;
    else if (i === 3) label = `Halfway checkpoint — ~${targetWeight}kg (${pctToGoal}% of the way)`;
    else label = `Final stretch — ~${targetWeight}kg (${pctToGoal}% of the way)`;

    return { day, label };
  });

  return (
    <div className="bg-surface border border-border rounded-2xl p-4">
      <p className="text-3xs uppercase tracking-wide text-neutral-400 mb-1">Vitality Protocol</p>
      <p className="text-sm font-medium mb-1">{notStarted ? `Starts ${new Date(cp.start_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}` : `Day ${dayNum} of ${programDays}`}</p>
      <p className="text-xs text-neutral-400 mb-4">{noGoal ? 'Your coach will add your goal weight.' : `${verb} toward ${cp.goal_weight}kg (${totalChange}kg ${goalType === 'lose' ? 'to lose' : 'to gain'} from ${cp.start_weight}kg)`}</p>
      <div className="flex flex-col gap-2">
        {milestones.map((m) => {
          const done = !notStarted && dayNum > m.day;
          const active = !notStarted && !done && dayNum >= m.day - 3;
          return (
            <div key={m.day} className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-sm ${done ? 'border-brand bg-brand-light' : active ? 'border-amber-400 bg-amber-50' : 'border-border'}`}>
              <span className={done ? 'text-brand-dark' : active ? 'text-amber-600' : 'text-neutral-300'}>{done ? '✓' : '○'}</span>
              <span className={`flex-1 ${done ? 'text-brand-dark' : active ? 'text-amber-700' : 'text-neutral-500'}`}>{m.label}</span>
              <span className="text-2xs text-neutral-400">Day {m.day}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
