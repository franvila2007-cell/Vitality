import type { Metadata } from 'next';
import { P2027Shell } from '@/components/project2027/shell';
import { CREDIT_CALLS_NEEDED, CREDIT_CLAIM_DAYS, CREDIT_MIN_FOOD_DAYS, P2027_END, P2027_START, P2027_WEEKS, addDaysStr, prettyDate } from '@/lib/project2027/config';

export const metadata: Metadata = {
  title: 'Terms · Vitality Reinvention Programme',
  description: 'The Vitality Reinvention Programme terms.',
};

// Static. Follows the signed coaching agreement (the PDF on /coach/links); change
// both together. The page is public, so prices are left to the agreement.
type Section = { title: string; paras?: string[]; list?: string[]; after?: string[] };

const BEFORE_CREDIT: Section[] = [
  {
    title: '1. Payment',
    paras: ['Your price and payment option are written in your coaching agreement. Your place is confirmed when your payment arrives.', 'If we agree instalments with you before you sign, this is not a subscription and stops after the last agreed payment. If an instalment is more than 7 days late, we may pause your coaching until it is paid.'],
  },
  {
    title: '2. Your programme',
    paras: [`This is a ${P2027_WEEKS}-week group coaching programme led by Francesco Vila, for adults aged 18 or over. It runs from ${prettyDate(P2027_START)} to ${prettyDate(P2027_END)} 2027 and includes:`],
    list: [
      'a 1-to-1 goal call, where one realistic goal is agreed and written down;',
      'a personal protocol (nutrition, training and habits) and meal plan, within 7 days of your goal call and completed onboarding form, whichever comes later;',
      'one live group call each week, recorded so you can watch it later;',
      'a weekly lesson, and a weekly check-in that a coach reviews;',
      'personal video messages from your coach, going over your protocol, reviewing your check-in forms and talking you through what to do next;',
      'a 1-to-1 review in week 6;',
      "access to the Vitality app and the private members' WhatsApp chat during the programme; and",
      '1-to-1 message support on weekdays, 8am to 8pm.',
    ],
    after: ['Outside those hours replies take longer. Even within them a reply may not be instant, but we aim to answer within one working day.', 'It does not include weekly 1-to-1 calls. If another Vitality coach will regularly help with your check-ins or messages, we tell you before you pay. Discounts from partner companies are extras offered by them and can change.'],
  },
];

const CREDIT_CONDITIONS = [
  'You submitted every weekly check-in.',
  `You attended at least ${CREDIT_CALLS_NEEDED} of the ${P2027_WEEKS} group calls. A recording counts only if you had a genuine reason to miss the call, told us, and watched it before the next one.`,
  'You completed at least 90% of the training agreed with your coach.',
  `You followed your plan and logged your food on at least ${CREDIT_MIN_FOOD_DAYS} days every week.`,
  `You claimed in writing by ${prettyDate(addDaysStr(P2027_END, CREDIT_CLAIM_DAYS))} 2027.`,
];

const AFTER_CREDIT: Section[] = [
  {
    title: '4. If you change your mind',
    paras: ['Within 14 days of signing: the law gives you 14 days to cancel, for any reason. Email or WhatsApp us. Because you ask us to start straight away, we keep the value of what you have already received: your protocol and meal plan once they have been delivered, and one twelfth of the rest of your price for each programme week that has started. The amounts are in your agreement. We refund the rest within 14 days of your message.', 'After 14 days: there are no refunds for a change of mind, a change of schedule or not using the programme. Your place cannot be passed to someone else.', 'If you pay by instalments and leave after 14 days, you must still pay every instalment that is left, on its normal date, up to the full instalment price in your agreement. Instalments spread the price of the whole programme. They are not a month-to-month membership you can stop. The only exceptions are a genuine, serious life event (section 5) or if we do not deliver the programme (section 6).'],
  },
  {
    title: '5. Serious illness, injury, bereavement or another genuine life event',
    paras: ["If a serious illness, injury, bereavement or another serious and unexpected life event means you cannot continue, tell us in writing as soon as you can. We may ask for reasonable proof, such as a doctor's note confirming that you cannot take part. You do not need to share your diagnosis, and we use what you send only to make this decision.", 'Once we have confirmed your situation, we will offer you a place in a future round and may refund up to 50% of what you have paid, depending on how much of the programme you have already received. We confirm the outcome in writing, and any remaining instalments are paused while we decide. If we agree that you can leave, you do not have to pay them. If you take a place in a future round instead, they restart when that round starts.'],
  },
  {
    title: '6. If Vitality cannot deliver',
    list: [
      'Before the start: if we cancel the programme, we refund you in full.',
      'After the start: if we have to end the programme early, we refund the weeks we did not deliver.',
      'If something is missing: if you believe we have not provided something listed in section 2, tell us in writing what it is. We have 14 days to put it right. If we do not, you can end the agreement and we refund the part that was not delivered.',
    ],
    after: ['Moving a call to another time, a different coach covering a call, a reply outside support hours, calls or lessons you missed, or not reaching your goal do not count as a failure to deliver. Section 3 covers what happens if you miss your goal. Nothing in these terms takes away your statutory consumer rights.'],
  },
  {
    title: '7. Your health',
    paras: ["Vitality provides nutrition and habit coaching, not medical advice or treatment. Speak to your doctor before starting if you have a medical condition, take medication, are pregnant, or have a history of disordered eating, and tell us if anything changes. We may ask you to wait, or suggest different support, if the programme isn't right for you."],
  },
  {
    title: '8. Your data and the group',
    paras: ['We use the information you share, including health information, only to coach you, and we keep it private. You can ask us to show, correct or delete it at any time. We never post your name, photos, messages or results without your separate written permission.', "Group calls are recorded for members only. You can keep your camera off and use only your first name. Please be respectful, keep what other members share private, and don't record or forward calls, messages or programme materials. We may remove someone who harasses or puts others at risk."],
  },
];

const body = 'mt-2 text-[15px] leading-relaxed text-neutral-600';

function TermsSection({ s }: { s: Section }) {
  return (
    <section>
      <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
      {s.paras?.map((p) => <p key={p} className={body}>{p}</p>)}
      {s.list && <ul className={`${body} flex list-disc flex-col gap-1.5 pl-5`}>{s.list.map((l) => <li key={l}>{l}</li>)}</ul>}
      {s.after?.map((p) => <p key={p} className={body}>{p}</p>)}
    </section>
  );
}

export default function Project2027TermsPage() {
  return (
    <P2027Shell>
      <div className="assess-rise pt-10 sm:pt-14">
        <h1 className="text-[36px] font-semibold leading-[1.05] tracking-tight sm:text-5xl">Vitality Reinvention Programme terms</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-neutral-600">These are the main terms of the coaching agreement you sign when you join. Your signed agreement has the full details, including your price.</p>

        <div className="mt-8 flex flex-col gap-8">
          {BEFORE_CREDIT.map((s) => <TermsSection key={s.title} s={s} />)}

          <section id="credit" className="rounded-3xl border border-brand/20 bg-white p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] sm:p-8">
            <h2 className="text-xl font-semibold tracking-tight">3. The €400 coaching credit</h2>
            <p className={body}>If you finish the programme, do everything below and still miss the goal written down on your goal call, you receive a €400 credit towards 1-to-1 coaching with Vitality. To qualify:</p>
            <ul className="mt-4 flex flex-col gap-3">
              {CREDIT_CONDITIONS.map((c) => (
                <li key={c} className="flex items-start gap-3 text-[15px] leading-relaxed text-neutral-800">
                  <span className="assess-gradient mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  </span>
                  {c}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[15px] leading-relaxed text-neutral-600">We check this against your check-ins, calls and food log. The credit is used at our standard 1-to-1 price on the day you sign your agreement, and you must start using it within 60 days of us confirming it. It is not a refund, cannot be exchanged for cash or passed to someone else, and can be claimed once.</p>
          </section>

          {AFTER_CREDIT.map((s) => <TermsSection key={s.title} s={s} />)}
        </div>
      </div>
    </P2027Shell>
  );
}
