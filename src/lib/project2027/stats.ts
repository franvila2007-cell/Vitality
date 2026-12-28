import type { P2027CheckinRow, P2027MemberRow } from '@/lib/supabase/database.types';
import {
  addDaysStr, callDay, CREDIT_CALLS_NEEDED, CREDIT_CLAIM_DAYS, CREDIT_MIN_FOOD_DAYS, maltaToday, P2027_END, P2027_WEEKS,
  phaseFor, rawWeekFor, weekEnd, type Phase,
} from './config';

// Coach-side maths for Project 2027: which week it is, who owes a check-in,
// the flags on the member list and the EUR400 credit tracker. Pure functions of
// "today" plus the rows, so they can be tested with any date.

export type Timing = {
  today: string;
  phase: Phase;
  /** week to show as "this week" (1–12; 1 before the start, 12 after the end) */
  currentWeek: number;
  /** most recent week whose check-in is due: the current week on its Sunday, else the week before; 0 before week 1 is done */
  dueWeek: number;
  /** today is the Sunday check-in day */
  isSunday: boolean;
};

export function timingFor(today = maltaToday()): Timing {
  const phase = phaseFor(today);
  const raw = rawWeekFor(today);
  const currentWeek = Math.min(P2027_WEEKS, Math.max(1, raw));
  const isSunday = phase === 'running' && weekEnd(currentWeek) === today;
  const dueWeek = phase === 'before' ? 0 : phase === 'after' ? P2027_WEEKS : isSunday ? currentWeek : currentWeek - 1;
  return { today, phase, currentWeek, dueWeek, isSunday };
}

/** The latest check-in for each week (a member may submit twice). */
export function byWeek(checkins: P2027CheckinRow[]): Map<number, P2027CheckinRow> {
  const out = new Map<number, P2027CheckinRow>();
  for (const c of [...checkins].sort((a, b) => a.created_at.localeCompare(b.created_at))) out.set(c.week_number, c);
  return out;
}

export type MemberSummary = {
  member: P2027MemberRow;
  checkins: P2027CheckinRow[]; // newest first
  weeksChecked: number;
  lastCheckinAt: string | null;
  latestWeight: number | null;
  thisWeekIn: boolean;
  /** weeks up to the due week with no check-in */
  missedWeeks: number[];
  /** the due week is missing (red flag) */
  missedDue: boolean;
  /** answered Yes or "prefer to discuss" to the restrictive-eating question */
  restrictive: boolean;
  flagged: boolean;
};

export function summarise(member: P2027MemberRow, all: P2027CheckinRow[], t: Timing): MemberSummary {
  const checkins = all.filter((c) => c.member_id === member.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const weeks = byWeek(checkins);
  const active = member.status === 'active';
  const missedWeeks: number[] = [];
  if (active) for (let w = 1; w <= t.dueWeek; w++) if (!weeks.has(w)) missedWeeks.push(w);
  const missedDue = active && t.dueWeek >= 1 && !weeks.has(t.dueWeek);
  const restrictive = member.restrictive_eating !== 'no';
  const latestWeek = Math.max(0, ...weeks.keys());
  return {
    member, checkins,
    weeksChecked: weeks.size,
    lastCheckinAt: checkins[0]?.created_at ?? null,
    latestWeight: latestWeek ? Number(weeks.get(latestWeek)!.weight_kg) : null,
    thisWeekIn: weeks.has(t.currentWeek),
    missedWeeks, missedDue, restrictive,
    flagged: missedDue || restrictive,
  };
}

/** Weekly group calls (Thursdays) that have happened by today. */
export function callsHeld(today: string): number {
  return Array.from({ length: P2027_WEEKS }, (_, i) => i + 1).filter((w) => callDay(w) <= today).length;
}

export type Check = { label: string; state: 'ok' | 'bad' | 'pending'; detail: string };

/** EUR400 credit tracker: the measurable conditions. The coach judges the goal and the training, as the agreed sessions aren't stored. */
export function creditFor(s: MemberSummary, t: Timing): { checks: Check[]; onTrack: boolean; claimBy: string } {
  const weeks = byWeek(s.checkins);
  const due = t.dueWeek;
  const done = [...weeks.keys()].filter((w) => w <= due).length;
  const foodOk = [...weeks.entries()].filter(([w, c]) => w <= due && c.days_food_logged >= CREDIT_MIN_FOOD_DAYS).length;
  const held = callsHeld(t.today);
  const attended = s.member.calls_attended;
  const missed = Math.max(0, held - attended);
  const canMiss = P2027_WEEKS - CREDIT_CALLS_NEEDED;
  const sessions = [...weeks.entries()].filter(([w]) => w <= due).reduce((n, [, c]) => n + Number(c.sessions_completed), 0);
  const state = (ok: boolean, started: boolean): Check['state'] => (!started ? 'pending' : ok ? 'ok' : 'bad');
  const checks: Check[] = [
    { label: 'Every weekly check-in submitted', state: state(done === due, due > 0), detail: due ? `${done} of ${due} weeks` : 'Starts at the end of week 1' },
    { label: `Food logged ${CREDIT_MIN_FOOD_DAYS}+ days a week`, state: state(foodOk === due, due > 0), detail: due ? `${foodOk} of ${due} weeks` : 'Starts at the end of week 1' },
    { label: `${CREDIT_CALLS_NEEDED} of ${P2027_WEEKS} group calls attended`, state: state(missed <= canMiss, held > 0), detail: held ? `${attended} of ${held} so far, ${missed} missed (${canMiss} allowed)` : 'First call is the first Thursday' },
    { label: '90% of agreed training done', state: 'pending', detail: due ? `${sessions} sessions logged, you decide` : 'Starts at the end of week 1' },
  ];
  return { checks, onTrack: checks.every((c) => c.state !== 'bad'), claimBy: addDaysStr(P2027_END, CREDIT_CLAIM_DAYS) };
}
