import type { Metadata } from 'next';
import { P2027Shell } from '@/components/project2027/shell';
import { GUARANTEE_CLAIM_DAYS, GUARANTEE_MIN_FOOD_DAYS, P2027_END, P2027_START, prettyDate } from '@/lib/project2027/config';

export const metadata: Metadata = {
  title: 'Terms · Vitality Reinvention Programme',
  description: 'The Vitality Reinvention Programme terms and guarantee.',
};

// Static. The placeholder sections are for the coach to replace; the guarantee
// section is the real wording.
const PLACEHOLDER_SECTIONS: { title: string; body: string }[] = [
  { title: 'The programme', body: `The Vitality Reinvention Programme is a 12-week group coaching programme running from ${prettyDate(P2027_START)} to ${prettyDate(P2027_END)} 2027. [Placeholder: describe what is included, such as the weekly group call, meal plan, check-ins and group chat.]` },
  { title: 'Payment', body: '[Placeholder: price, what is paid, payment dates and what happens if a payment is missed.]' },
  { title: 'Cancellations and refunds', body: '[Placeholder: cancellation window and refund policy.]' },
  { title: 'Your health', body: 'Vitality coaching does not replace medical diagnosis or treatment. [Placeholder: medical disclaimer, and your responsibility to tell us about changes in your health.]' },
  { title: 'Your data', body: 'We store your onboarding answers, check-ins and progress photos only to coach you. Your health information is only seen by your coach. [Placeholder: how long data is kept, and how to ask for it to be deleted.]' },
  { title: 'Group rules', body: '[Placeholder: respect, privacy of other members and the group chat.]' },
];

const CONDITIONS = [
  'It is capped at 4 extra weeks of coaching.',
  'You attended at least 80% of the group calls, live or by replay.',
  'You submitted every weekly check-in.',
  `You logged your food ${GUARANTEE_MIN_FOOD_DAYS}+ days a week.`,
  `You claim within ${GUARANTEE_CLAIM_DAYS} days of finishing.`,
];

export default function Project2027TermsPage() {
  return (
    <P2027Shell>
      <div className="assess-rise pt-10 sm:pt-14">
        <h1 className="text-[36px] font-semibold leading-[1.05] tracking-tight sm:text-5xl">Vitality Reinvention Programme terms</h1>

        <div className="mt-8 flex flex-col gap-8">
          {PLACEHOLDER_SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-neutral-600">{s.body}</p>
            </section>
          ))}

          <section id="guarantee" className="rounded-3xl border border-brand/20 bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">The guarantee</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Hit your goal, or we keep coaching you 1-1. Free.</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-neutral-600">The guarantee applies when all of these are true:</p>
            <ul className="mt-3 flex flex-col gap-3">
              {CONDITIONS.map((c) => (
                <li key={c} className="flex items-start gap-3 text-[15px] leading-relaxed text-neutral-800">
                  <span className="assess-gradient mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  </span>
                  {c}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </P2027Shell>
  );
}
