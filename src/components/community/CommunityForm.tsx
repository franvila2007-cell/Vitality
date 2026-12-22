'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { validateSection, type Answers } from '@/lib/assessment/questions';
import { QuestionList } from '@/components/assessment/fields';
import { AREAS, COMMUNITY_SECTION, WHATSAPP_URL, average, scoreColour, weakest } from '@/lib/community/questions';

const Q = COMMUNITY_SECTION.questions;
const ABOUT = Q.filter((q) => ['first_name', 'last_name', 'email'].includes(q.id));
const SCORES = Q.filter((q) => AREAS.some((a) => a.id === q.id));
const GOAL = Q.filter((q) => ['goal', 'struggle', 'message'].includes(q.id));

function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Public community check-up (/community): a short form on how someone is doing, then a
// "where to improve" meter, then an invitation to the WhatsApp community (open to everyone).
export default function CommunityForm() {
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submissionId] = useState(newId);
  const honeypot = useRef<HTMLInputElement>(null);

  function setAnswer(id: string, v: string | string[]) {
    setAnswers((a) => ({ ...a, [id]: v }));
    if (errors[id]) setErrors((e) => { const r = { ...e }; delete r[id]; return r; });
  }

  async function submit() {
    if (submitting) return;
    const errs = validateSection(COMMUNITY_SECTION, answers);
    if (Object.keys(errs).length) {
      setErrors(errs);
      const first = Q.find((q) => errs[q.id]);
      if (first) document.getElementById(`q-${first.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!consent) { setSubmitError('Please tick the box so we can keep your answers.'); return; }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionId, answers, confirmed: true, company: honeypot.current?.value || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { setDone(true); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      if (res.status === 422 && data.errors) { setErrors(data.errors); return; }
      setSubmitError(data.error || 'Something went wrong. Please try again.');
    } catch {
      setSubmitError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const scores = Object.fromEntries(AREAS.map((a) => [a.id, Number(answers[a.id]) || 0]));
  const ranked = weakest(scores);
  const focus = ranked.filter((a) => a.score < 8).slice(0, 2);
  const first = typeof answers.first_name === 'string' ? answers.first_name.trim() : '';

  return (
    <div className="relative min-h-screen w-full bg-[#fbfdfd] text-neutral-900">
      <div aria-hidden className="assess-gradient absolute inset-x-0 top-0 h-1" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top_left,rgba(15,168,166,0.15),transparent_60%),radial-gradient(ellipse_at_top_right,rgba(76,184,230,0.13),transparent_55%)]" />

      <header className="relative mx-auto flex max-w-2xl items-center gap-3 px-5 pt-6 sm:pt-10">
        <Image src="/vitality-logo.png" alt="" width={30} height={24} priority />
        <div className="leading-none">
          <div className="text-[15px] font-semibold tracking-[0.28em] text-neutral-900">VITALITY</div>
          <div className="mt-1 text-[10px] font-medium tracking-[0.3em] text-brand">MALTA</div>
        </div>
      </header>

      <main className="relative mx-auto max-w-2xl px-5 pb-20">
        {done ? (
          <div className="assess-rise pt-12 sm:pt-16">
            <h1 className="text-[36px] font-semibold leading-[1.1] tracking-tight sm:text-[44px]">
              {first ? `Thanks, ${first}.` : 'Thanks.'} Here is where you are.
            </h1>
            <p className="mt-3 text-[17px] leading-relaxed text-neutral-600">
              Your overall score is <b className="text-neutral-900">{average(scores).toFixed(1)} out of 10</b>. The shorter the bar, the more room there is to improve.
            </p>

            <div className="mt-7 flex flex-col gap-4 rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6">
              {AREAS.map((a) => {
                const n = Number(scores[a.id]);
                return (
                  <div key={a.id}>
                    <div className="flex items-baseline justify-between text-[15px]">
                      <span className="font-medium">{a.label}</span>
                      <span className="tabular-nums text-neutral-500">{n}/10</span>
                    </div>
                    <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div className="h-full rounded-full" style={{ width: `${n * 10}%`, background: scoreColour(n) }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <h2 className="mt-9 text-xl font-semibold">{focus.length ? 'Where to focus first' : 'You are doing great'}</h2>
            {focus.length === 0 && <p className="mt-2 text-[16px] leading-relaxed text-neutral-600">Every area is 8 or higher. Keep going, and share what is working for you in the group.</p>}
            <div className="mt-3 flex flex-col gap-3">
              {focus.map((a) => (
                <div key={a.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold">{a.label}</span>
                    <span className="text-sm tabular-nums" style={{ color: scoreColour(a.score) }}>{a.score}/10</span>
                  </div>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-neutral-600">{a.tip}</p>
                </div>
              ))}
            </div>

            <div className="mt-9 rounded-3xl bg-[#e8f7f3] p-5 sm:p-6">
              <h2 className="text-xl font-semibold">Come and join us</h2>
              <p className="mt-2 text-[16px] leading-relaxed text-neutral-700">Everyone is welcome in the free Vitality WhatsApp community: tips, support and people on the same road.</p>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex h-14 w-full items-center justify-center rounded-2xl bg-[#25D366] px-6 text-[16px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(37,211,102,0.8)] transition hover:brightness-105 active:scale-[0.99]"
              >
                Join the WhatsApp community
              </a>
            </div>
          </div>
        ) : (
          <div className="assess-rise pt-12 sm:pt-16">
            <h1 className="text-[40px] font-semibold leading-[1.05] tracking-tight sm:text-5xl">
              Vitality <span className="assess-gradient bg-clip-text text-transparent">check-up</span>
            </h1>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-neutral-600">
              A quick check-up on your health and habits. It takes about 2 minutes, and at the end you will see where you are strongest and where to improve.
            </p>

            <QuestionList questions={ABOUT} answers={answers} errors={errors} onChange={setAnswer} />

            <h2 className="mt-12 text-2xl font-semibold tracking-tight">How are you doing right now?</h2>
            <p className="mt-1 text-[15px] text-neutral-500">Score each from 1 to 10. 10 is great.</p>
            <QuestionList questions={SCORES} answers={answers} errors={errors} onChange={setAnswer} />

            <h2 className="mt-12 text-2xl font-semibold tracking-tight">Your goal</h2>
            <QuestionList questions={GOAL} answers={answers} errors={errors} onChange={setAnswer} />

            <label className="mt-8 flex cursor-pointer items-start gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
              <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setSubmitError(null); }} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" />
              <span className="text-sm leading-relaxed text-neutral-700">I&apos;m happy for Vitality to keep my answers and email me about my check-up and the community.</span>
            </label>

            <input ref={honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px] h-0 w-0 opacity-0" />

            {Object.keys(errors).length > 0 && <p className="mt-6 text-sm text-red-600" role="alert">Please answer the highlighted questions.</p>}
            {submitError && <p className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{submitError}</p>}

            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="assess-gradient mt-8 h-14 w-full rounded-2xl px-6 text-[15px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(15,168,166,0.55)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-70"
            >
              {submitting ? 'Sending…' : 'See my results'}
            </button>
          </div>
        )}
      </main>
      <footer className="relative pb-8 text-center text-[11px] tracking-wide text-neutral-400">Vitality Malta</footer>
    </div>
  );
}
