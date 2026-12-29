import { V_PLAN_SECTIONS } from '@/lib/mealPlan/vPlanQuestions';
import Link from 'next/link';
import { Suspense } from 'react';
import PlanActivity from '@/components/coach/PlanActivity';
import PlanProgress from '@/components/coach/PlanProgress';
import PlanSomethingElse from '@/components/coach/PlanSomethingElse';
import MealPlanInbox from '@/components/coach/MealPlanInbox';

// V Plans: meal-plan requests from Vitality's own clients via the public
// /vitality-meal-plan form — kept apart from assessments and IronBodyFit requests.
export default function VPlansPage() {
  return (
    <MealPlanInbox
      source="vitality"
      sections={V_PLAN_SECTIONS}
      title="V Plans"
      emptyText="No V Plan requests yet. Send your clients the /vitality-meal-plan link."
    >
      <p className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm"><Link href="/coach/shops" className="font-medium text-brand-dark hover:underline">Shops in Malta and Gozo →</Link><Link href="/coach/shop-prices" className="font-medium text-brand-dark hover:underline">Shop prices →</Link><Link href="/coach/food-costs" className="font-medium text-brand-dark hover:underline">Food costs →</Link></p>
      <Suspense fallback={null}><PlanProgress /></Suspense>
      <Suspense fallback={null}><PlanActivity /></Suspense>
      <Suspense fallback={null}><PlanSomethingElse /></Suspense>
    </MealPlanInbox>
  );
}
