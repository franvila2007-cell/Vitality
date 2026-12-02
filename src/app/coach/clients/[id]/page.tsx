import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import TargetsEditor from '@/components/coach/TargetsEditor';
import RankOverride from '@/components/coach/RankOverride';
import BadgeShelf from '@/components/BadgeShelf';
import CoachNoteEditor from '@/components/coach/CoachNoteEditor';
import DailyMessageEditor from '@/components/coach/DailyMessageEditor';
import HabitHistory from '@/components/coach/HabitHistory';
import { fetchAll } from '@/lib/supabase/paginate';
import RemoveClientButton from '@/components/coach/RemoveClientButton';
import ResendInviteButton from '@/components/coach/ResendInviteButton';
import MicronutrientPanel from '@/components/MicronutrientPanel';
import WeightTrendGraph from '@/components/WeightTrendGraph';
import AssessmentAnswers from '@/components/coach/AssessmentAnswers';
import type { Answers } from '@/lib/assessment/questions';
import { computeDayRank, RANK_META } from '@/lib/ranking';
import { HABIT_SCHEDULE_COLUMNS, completionsByDate, habitDay, type Habit } from '@/lib/habits';
import { coachToday } from '@/lib/date';
import { packageContext } from '@/lib/crm/packages';
import CrmStopPackage from '@/components/crm/CrmStopPackage';
import { shortDate } from '@/lib/crm/format';
import CrmPackageEditor from '@/components/crm/CrmPackageEditor';
import BookingAccessCard from '@/components/coach/BookingAccessCard';
import { bookingAccess } from '@/lib/bookingAccess';
import { academyAccess } from '@/lib/academy';
import { computeMicroTotals, type MicronutrientKey } from '@/lib/micronutrients';
import { getProjections, computeMonthColors, STATUS_META, type GoalType } from '@/lib/progress';

// Auth/role guard and the top header bar now live in coach/layout.tsx.
export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [profileRes, clientProfileRes, targetsRes, checkpointsRes, historyRes, habitsRes, habitCompletionsRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', id).single(),
    supabase.from('client_profiles').select('*').eq('user_id', id).maybeSingle(),
    supabase.from('targets').select('*').eq('user_id', id).maybeSingle(),
    supabase.from('weight_checkpoints').select('*').eq('user_id', id).order('month_index'),
    supabase.from('food_log_entries').select('*').eq('user_id', id).order('date', { ascending: false }).limit(500),
    supabase.from('habits').select(HABIT_SCHEDULE_COLUMNS).eq('user_id', id),
    // Past days are scored against each habit's own schedule (starts_on /
    // archived_on / days), but against today's targets — this app doesn't
    // track historical versions of targets.
    // Past 1000 rows PostgREST silently truncates, so page through the history.
    fetchAll<{ habit_id: string; date: string }>((from, to) => supabase.from('habit_completions').select('habit_id, date').eq('user_id', id).eq('completed', true).order('date', { ascending: false }).range(from, to)),
  ]);

  if (profileRes.error || !profileRes.data) notFound();
  // Onboarding assessments are submitted from the public form before/without
  // a login, so they're linked to the client by email rather than user id.
  const { data: assessment } = await supabase
    .from('assessments').select('answers, created_at')
    .ilike('email', profileRes.data.email.replace(/[\\%_]/g, '\\$&'))
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  // Their CRM contact (every client has one) — for the package card.
  // Full habit rows (labels, emoji, who added them) for the habit history card.
  const { data: habitRows } = await supabase.from('habits').select('*').eq('user_id', id).order('sort_order', { ascending: true });
  const { data: dayMessages } = await supabase
    .from('coach_daily_messages').select('date, body').eq('user_id', id)
    .order('date', { ascending: false }).limit(40);
  const [{ data: crmContact }, pkgCtx] = await Promise.all([
    supabase.from('crm_contacts').select('id, brand, package, package_price, package_list_price, package_start, payment_plan, payment_method, is_free, stopped_on, stopped_reason, price_before_stop').eq('client_id', id).maybeSingle(),
    packageContext(supabase, id),
  ]);
  const [access, academy] = await Promise.all([bookingAccess(supabase, id), academyAccess(supabase, id)]);
  const clientProfile = clientProfileRes.data;
  const targets = targetsRes.data;
  const habits = habitsRes.data || [];
  const rankTargets = targets ? { calories: targets.calories, protein_g: targets.protein_g, carbs_g: targets.carbs_g, fat_g: targets.fat_g } : null;

  const doneByDate = completionsByDate(habitCompletionsRes);
  const habitInputs = (date: string) => {
    const { total, done } = habitDay(habits, doneByDate, date);
    return { habitsTotal: total, habitsDone: done };
  };

  type DayMeal = { name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; quality_score: number | null; estimated: boolean } & Record<MicronutrientKey, number | null>;
  const mealsByDate = new Map<string, DayMeal[]>();
  for (const row of historyRes.data || []) {
    const arr = mealsByDate.get(row.date) || [];
    arr.push({
      name: row.name, calories: row.calories, protein_g: row.protein_g, carbs_g: row.carbs_g, fat_g: row.fat_g,
      quality_score: row.quality_score, estimated: row.estimated,
      fiber_g: row.fiber_g, sugar_g: row.sugar_g, sodium_mg: row.sodium_mg,
      calcium_mg: row.calcium_mg, iron_mg: row.iron_mg, potassium_mg: row.potassium_mg, magnesium_mg: row.magnesium_mg, zinc_mg: row.zinc_mg,
      vitamin_a_mcg: row.vitamin_a_mcg, vitamin_c_mg: row.vitamin_c_mg, vitamin_d_mcg: row.vitamin_d_mcg,
      vitamin_e_mg: row.vitamin_e_mg, vitamin_k_mcg: row.vitamin_k_mcg,
      vitamin_b6_mg: row.vitamin_b6_mg, vitamin_b12_mcg: row.vitamin_b12_mcg, folate_mcg: row.folate_mcg,
    });
    mealsByDate.set(row.date, arr);
  }
  const historyDates = [...mealsByDate.keys()].sort((a, b) => (a < b ? 1 : -1)).slice(0, 30);
  const historyDays = historyDates.map((date) => {
    const meals = mealsByDate.get(date)!;
    const t = meals.reduce((a, m) => ({ cal: a.cal + m.calories, prot: a.prot + m.protein_g, carb: a.carb + m.carbs_g, fat: a.fat + m.fat_g }), { cal: 0, prot: 0, carb: 0, fat: 0 });
    const rank = computeDayRank({ ...habitInputs(date), meals, targets: rankTargets }).rank;
    return { date, t, count: meals.length, rank };
  });

  const latestDate = historyRes.data?.[0]?.date ?? null;
  let rankBreakdown = null as ReturnType<typeof computeDayRank> | null;
  let currentOverride: 'gold' | 'silver' | 'bronze' | null = null;
  if (latestDate) {
    const overrideRes = await supabase.from('rank_overrides').select('rank').eq('user_id', id).eq('date', latestDate).maybeSingle();
    rankBreakdown = computeDayRank({ ...habitInputs(latestDate), meals: mealsByDate.get(latestDate) ?? [], targets: rankTargets });
    currentOverride = overrideRes.data?.rank ?? null;
  }

  // Same projected-vs-actual math the client sees on their own Progress
  // tab — was missing entirely from the coach's per-client view (just a
  // flat list of checkpoint numbers, no graph, no on-track signal), so a
  // coach checking in on a client's trajectory had to sign in as them to
  // see it visually at all.
  const checkpoints = checkpointsRes.data || [];
  let weightProgress: {
    months: number[]; actuals: (number | null)[]; colors: ReturnType<typeof computeMonthColors>;
    projections: number[]; trendPoints: { month: number; weight: number }[];
  } | null = null;
  if (clientProfile) {
    const goalType = clientProfile.goal_type as GoalType;
    const pace = (clientProfile.pace_config as Record<string, number[]>)?.[goalType] || [1.5, 1.5, 1.5, 1.5, 1.5, 1.5];
    const projections = getProjections(clientProfile.start_weight, goalType, pace);
    const months = [1, 2, 3, 4, 5, 6];
    const actuals = months.map((m) => (m === 1 ? clientProfile.start_weight : checkpoints.find((c) => c.month_index === m)?.weight ?? null));
    const colorActuals = months.map((m) => (m === 1 ? null : checkpoints.find((c) => c.month_index === m)?.weight ?? null));
    const colors = computeMonthColors(projections, colorActuals);
    const trendPoints = months
      .map((m, i) => ({ month: m, weight: actuals[i] }))
      .filter((p): p is { month: number; weight: number } => p.weight != null);
    weightProgress = { months, actuals, colors, projections, trendPoints };
  }

  return (
    <>
      <div className="border-b border-border">
        <div className="max-w-2xl mx-auto px-4 h-12 flex items-center">
          <Link href="/coach" className="text-sm text-neutral-400 hover:text-neutral-700">&larr; Clients</Link>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 flex flex-col gap-4 page-fade-in">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-h1 font-semibold">{profileRes.data.full_name || profileRes.data.email}</h1>
            <p className="text-sm text-neutral-400">{profileRes.data.email}</p>
            {crmContact?.stopped_on && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-[#fdf3e7] px-2.5 py-1 text-xs font-semibold text-[#8a5a14]">
                ⏹ Stopped early · {shortDate(crmContact.stopped_on)}{crmContact.stopped_reason ? ` · ${crmContact.stopped_reason}` : ''} <span className="font-normal opacity-70">· keeps the Academy</span>
              </p>
            )}
          </div>
          <Link href={`/coach/clients/${id}/view`} className="flex-shrink-0 rounded-lg border border-border text-neutral-600 px-3 py-2 text-xs font-medium hover:border-brand hover:text-brand-dark transition-colors">
            👁 View their app
          </Link>
        </div>

        <DailyMessageEditor userId={id} firstName={(profileRes.data.full_name || profileRes.data.email).trim().split(/\s+/)[0]} initial={dayMessages || []} />

        {crmContact && (
          <div className={`bg-surface border rounded-2xl p-4 ${crmContact.package ? 'border-border' : 'border-brand/40'}`}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium">{crmContact.package ? 'Package' : 'Which package did they join?'}</p>
              <Link href={`/coach/crm/contacts/${crmContact.id}`} className="text-xs font-medium text-brand-dark hover:opacity-70">CRM →</Link>
            </div>
            <CrmPackageEditor
              contactId={crmContact.id}
              brand={crmContact.brand}
              initial={{ package: crmContact.package, isFree: crmContact.is_free, price: crmContact.package_price != null ? Number(crmContact.package_price) : null, listPrice: crmContact.package_list_price != null ? Number(crmContact.package_list_price) : null, start: crmContact.package_start, plan: crmContact.payment_plan, method: crmContact.payment_method }}
              defaultStart={pkgCtx.defaultStart}
              suggestedPrices={pkgCtx.suggestedPrices}
            />
            {crmContact.package && crmContact.package_start && (
              <div className="mt-3 flex flex-col">
                <CrmStopPackage contactId={crmContact.id} brand={crmContact.brand} pkg={crmContact.package} isFree={crmContact.is_free} price={crmContact.package_price != null ? Number(crmContact.package_price) : null} start={crmContact.package_start} plan={crmContact.payment_plan} method={crmContact.payment_method}
                  stoppedOn={crmContact.stopped_on} stoppedReason={crmContact.stopped_reason} priceBeforeStop={crmContact.price_before_stop != null ? Number(crmContact.price_before_stop) : null} />
              </div>
            )}
          </div>
        )}

        <BookingAccessCard clientId={id} initial={{ calls: { allowed: access.allowed, source: access.source, callLimit: access.callLimit, callsLeft: access.callsLeft }, academy }} />

        {clientProfile ? (
          <div className="bg-surface border border-border rounded-2xl p-4 grid grid-cols-3 gap-2 text-center">
            <Stat label="Start" value={`${clientProfile.start_weight}kg`} />
            <Stat label="Current" value={`${clientProfile.current_weight}kg`} />
            <Stat label="Goal" value={`${clientProfile.goal_weight}kg (${clientProfile.goal_type})`} />
          </div>
        ) : (
          <p className="text-sm text-neutral-400">No program set up for this client yet.</p>
        )}

        {weightProgress && (
          <div className="bg-surface border border-border rounded-2xl p-4">
            <p className="text-sm font-medium mb-3">Weight progress</p>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {weightProgress.months.map((m, i) => (
                <div key={m} className={`rounded-lg border-l-4 px-2 py-2 text-center ${weightProgress!.colors[i] ? STATUS_META[weightProgress!.colors[i]!].cardClassName : 'border-l-neutral-200 bg-neutral-50 text-neutral-400'}`}>
                  <div className="text-3xs uppercase tracking-wide opacity-70">Month {m}</div>
                  <div className="text-sm font-semibold">{weightProgress!.actuals[i] != null ? `${weightProgress!.actuals[i]}kg` : `→${weightProgress!.projections[i - 1] ?? clientProfile!.start_weight}kg`}</div>
                </div>
              ))}
            </div>
            <p className="text-2xs uppercase tracking-wide text-neutral-400 mb-2">Weigh-in trend</p>
            <WeightTrendGraph points={weightProgress.trendPoints} goalWeight={clientProfile!.goal_weight} goalType={clientProfile!.goal_type as GoalType} />
          </div>
        )}

        {assessment ? (
          <details className="bg-surface border border-border rounded-2xl p-4 group">
            <summary className="text-sm font-medium cursor-pointer list-none flex items-center justify-between [&::-webkit-details-marker]:hidden">
              <span>Onboarding assessment <span className="text-2xs font-normal text-neutral-400">· {new Date(assessment.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
              <span className="text-neutral-400 text-xs group-open:rotate-180 transition-transform">▾</span>
            </summary>
            <div className="mt-4">
              <AssessmentAnswers answers={assessment.answers as Answers} />
            </div>
          </details>
        ) : (
          <div className="bg-surface border border-border rounded-2xl p-4 text-sm text-neutral-400">
            Onboarding assessment not submitted yet. Send them the <span className="font-mono text-neutral-600">/assessment</span> link (they should use this same email).
          </div>
        )}

        <TargetsEditor userId={id} initial={targets} />

        <HabitHistory
          habits={(habitRows || []) as Habit[]}
          doneByDate={doneByDate}
          today={coachToday()}
          firstName={(profileRes.data.full_name || profileRes.data.email).trim().split(/\s+/)[0]}
        />

        {clientProfile && <CoachNoteEditor userId={id} initial={clientProfile.coach_note} />}

        {latestDate && (mealsByDate.get(latestDate)?.length ?? 0) > 0 && (
          <div className="bg-surface border border-border rounded-2xl p-4">
            <p className="text-sm font-medium mb-3">What they ate · {latestDate}</p>
            <FoodList meals={mealsByDate.get(latestDate)!} />
          </div>
        )}

        {rankBreakdown && latestDate && (
          <RankOverride userId={id} date={latestDate} breakdown={rankBreakdown} initialOverride={currentOverride} />
        )}

        <BadgeShelf userId={id} title="Their badges" />

        {latestDate && (mealsByDate.get(latestDate)?.length ?? 0) > 0 && (
          <details className="bg-surface border border-border rounded-2xl p-4 group">
            <summary className="text-sm font-medium cursor-pointer list-none flex items-center justify-between [&::-webkit-details-marker]:hidden">
              Micronutrients · {latestDate}
              <span className="text-neutral-400 text-xs group-open:rotate-180 transition-transform">▾</span>
            </summary>
            <div className="mt-3">
              <MicronutrientPanel
                totals={computeMicroTotals(mealsByDate.get(latestDate)!)}
                hasAnyData={mealsByDate.get(latestDate)!.some((m) => m.quality_score != null)}
              />
            </div>
          </details>
        )}

        <div className="bg-surface border border-border rounded-2xl p-4">
          <p className="text-sm font-medium mb-3">Daily intake history</p>
          {historyDays.length === 0 && <p className="text-sm text-neutral-400">No entries logged yet.</p>}
          <div className="flex flex-col divide-y divide-border">
            {historyDays.map(({ date, t, count, rank }) => (
              <details key={date} className="group py-2">
                <summary className="flex items-center justify-between text-sm gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="text-neutral-500 flex-shrink-0">{date}</span>
                  <span className="text-neutral-700 flex-1 min-w-0 truncate text-right">{Math.round(t.cal)} kcal · {Math.round(t.prot)}p {Math.round(t.carb)}c {Math.round(t.fat)}f</span>
                  <span className="text-2xs text-neutral-400 flex-shrink-0">{count} {count === 1 ? 'entry' : 'entries'}</span>
                  <span className="flex-shrink-0" title={RANK_META[rank].label}>{RANK_META[rank].emoji}</span>
                </summary>
                <div className="mt-2 pl-1">
                  <FoodList meals={mealsByDate.get(date) ?? []} />
                  <details className="mt-3 rounded-xl border border-border group/micro">
                    <summary className="flex items-center justify-between px-3 py-2 text-xs font-medium text-neutral-600 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                      Micronutrients
                      <span className="text-neutral-400 text-2xs group-open/micro:rotate-180 transition-transform">▾</span>
                    </summary>
                    <div className="px-3 pb-3">
                      <MicronutrientPanel
                        totals={computeMicroTotals(mealsByDate.get(date) ?? [])}
                        hasAnyData={(mealsByDate.get(date) ?? []).some((m) => m.quality_score != null)}
                        emptyText="Vitto hasn't estimated micronutrients for this day's entries (manual or older entries don't get them)."
                      />
                    </div>
                  </details>
                </div>
              </details>
            ))}
          </div>
        </div>

        <ResendInviteButton userId={id} />

        <RemoveClientButton userId={id} clientName={profileRes.data.full_name || profileRes.data.email} />
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-neutral-50 rounded-lg py-2">
      <div className="text-[10px] uppercase text-neutral-400">{label}</div>
      <div className="text-sm font-medium">{value}</div>
    </div>
  );
}

function qualityColor(score: number | null): string {
  if (score == null) return 'text-neutral-300';
  if (score >= 70) return 'text-status-good-text';
  if (score >= 40) return 'text-status-warn-text';
  return 'text-status-bad-text';
}

function FoodList({ meals }: { meals: { name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; quality_score: number | null; estimated: boolean }[] }) {
  if (meals.length === 0) return <p className="text-sm text-neutral-400">No entries.</p>;
  return (
    <div className="flex flex-col gap-1.5">
      {meals.map((m, i) => (
        <div key={i} className="flex items-center gap-2 bg-neutral-50 rounded-lg px-3 py-2 text-sm">
          <span className="flex-1 min-w-0 truncate">{m.name}{m.estimated && <span className="text-neutral-400"> (est.)</span>}</span>
          <span className="flex-shrink-0 text-2xs text-neutral-400 whitespace-nowrap">{Math.round(m.calories)} kcal · {Math.round(m.protein_g)}p {Math.round(m.carbs_g)}c {Math.round(m.fat_g)}f</span>
          <span className={`flex-shrink-0 text-2xs font-medium w-8 text-right ${qualityColor(m.quality_score)}`} title="Food quality score">
            {m.quality_score ?? '—'}
          </span>
        </div>
      ))}
    </div>
  );
}
