'use client';

import { useEffect, useRef, useState } from 'react';
import { validateSection, type Answers } from '@/lib/assessment/questions';
import { QuestionList } from '@/components/assessment/fields';
import { CHECKIN_SECTIONS } from '@/lib/project2027/questions';
import { checkinWeekFor, EMAIL_RE, P2027_WEEKS, PHOTO_WEEKS } from '@/lib/project2027/config';
import { PhotoPicker, uploadPhotos, type Photos } from './photos';
import { BackButton, CheckMark, P2027Shell, PrimaryButton, Spinner, StepBar } from './shell';

// Project 2027 Sunday check-in: email (remembered on this device) → three short
// steps → photos on weeks 4, 8 and 12 only. Under two minutes. Same look as the
// onboarding. Rendered client-only (see CheckinLoader).

const EMAIL_KEY = 'vitality-p2027-checkin-email';
const DRAFT_KEY = 'vitality-p2027-checkin-draft';

type Draft = { email: string; week: number; answers: Answers; step: number; submissionId: string };

function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function remove(key: string) {
  try { localStorage.removeItem(key); } catch {}
}

export default function CheckinForm() {
  const [phase, setPhase] = useState<'email' | 'form' | 'done'>('email');
  const [email, setEmail] = useState(() => read<string>(EMAIL_KEY) ?? '');
  const [week, setWeek] = useState(() => checkinWeekFor());
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [submissionId, setSubmissionId] = useState(newId);
  const [photos, setPhotos] = useState<Photos>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);

  const hasPhotos = PHOTO_WEEKS.includes(week);
  const total = CHECKIN_SECTIONS.length + (hasPhotos ? 1 : 0);
  const section = step < CHECKIN_SECTIONS.length ? CHECKIN_SECTIONS[step] : null;
  const progress = phase === 'done' ? 100 : Math.round((step / total) * 100);

  // Keep a draft so closing the tab mid-check-in loses nothing.
  useEffect(() => {
    if (phase === 'form') write(DRAFT_KEY, { email, week, answers, step, submissionId } satisfies Draft);
  }, [phase, email, week, answers, step, submissionId]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, [phase, step]);

  async function start() {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) { setMessage('Please enter a valid email address.'); return; }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/project-2027/check-in/lookup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage(data.error || 'Something went wrong. Please try again.'); return; }
      if (!data.found) { setMessage("We couldn't find that email. Use the one you signed up to the programme with."); return; }
      write(EMAIL_KEY, e);
      const draft = read<Draft>(DRAFT_KEY);
      if (draft && draft.email === e && draft.week === week && draft.submissionId) {
        setAnswers(draft.answers ?? {});
        setStep(Math.min(draft.step ?? 0, CHECKIN_SECTIONS.length + (PHOTO_WEEKS.includes(week) ? 1 : 0) - 1));
        setSubmissionId(draft.submissionId);
      } else {
        setAnswers({});
        setStep(0);
        setSubmissionId(newId());
      }
      setPhase('form');
    } catch {
      setMessage("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function setAnswer(id: string, v: string | string[]) {
    setAnswers((a) => ({ ...a, [id]: v }));
    if (errors[id]) setErrors((x) => { const r = { ...x }; delete r[id]; return r; });
  }

  function next() {
    if (section) {
      const errs = validateSection(section, answers);
      if (Object.keys(errs).length) {
        setErrors(errs);
        const q = section.questions.find((x) => errs[x.id]);
        if (q) requestAnimationFrame(() => document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        return;
      }
    }
    setErrors({});
    setStep((s) => Math.min(s + 1, total - 1));
  }

  function back() {
    setErrors({});
    setMessage(null);
    if (step === 0) { setPhase('email'); return; }
    setStep((s) => s - 1);
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const e = email.trim().toLowerCase();
      let photoPaths: string[] = [];
      if (hasPhotos) {
        try { photoPaths = await uploadPhotos({ kind: 'checkin', submissionId, email: e, photos }); }
        catch (err) { setMessage(err instanceof Error ? err.message : 'Photos did not upload. Please try again.'); return; }
      }
      const res = await fetch('/api/project-2027/check-in', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submissionId, email: e, week, answers, photoPaths, company: honeypot.current?.value || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) { remove(DRAFT_KEY); setPhase('done'); return; }
      if (res.status === 422 && data.errors) { setErrors(data.errors); setStep(Math.min(data.section ?? 0, CHECKIN_SECTIONS.length - 1)); return; }
      if (data.code === 'no_member') { setMessage(data.error); setPhase('email'); return; }
      setMessage(data.error || 'Something went wrong. Please try again.');
    } catch {
      setMessage("We couldn't reach the server. Check your connection and try again. Your answers are saved.");
    } finally {
      setBusy(false);
    }
  }

  const errorBox = message && <p className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{message}</p>;

  return (
    <P2027Shell stickyBar={phase === 'form' ? <StepBar label={`Step ${step + 1} of ${total}`} title={section?.title ?? 'Progress photos'} progress={progress} /> : null}>
      {phase === 'email' && (
        <div className="assess-rise pt-14 sm:pt-20">
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Weekly <span className="assess-gradient bg-clip-text text-transparent">check-in.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-neutral-600">Under 2 minutes. Start with the email you joined the programme with.</p>

          <label htmlFor="ci-email" className="mt-8 block text-[15px] font-medium text-neutral-900">Email</label>
          <input
            id="ci-email" type="email" autoComplete="email" autoCapitalize="none" value={email}
            onChange={(e) => { setEmail(e.target.value); setMessage(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') start(); }}
            className="mt-3 h-14 w-full rounded-2xl border border-neutral-200 bg-white px-4 text-base text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10"
          />

          <label htmlFor="ci-week" className="mt-7 block text-[15px] font-medium text-neutral-900">Week</label>
          <p className="mt-1 text-sm text-neutral-500">We worked this out from today&apos;s date. Change it if you&apos;re catching up on a different week.</p>
          <select
            id="ci-week" value={week} onChange={(e) => setWeek(Number(e.target.value))}
            className="mt-3 h-14 w-full rounded-2xl border border-neutral-200 bg-white px-4 text-base text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10"
          >
            {Array.from({ length: P2027_WEEKS }, (_, i) => <option key={i + 1} value={i + 1}>Week {i + 1}</option>)}
          </select>

          {errorBox}
          <div className="mt-8 flex">
            <PrimaryButton onClick={start} disabled={busy}>{busy ? <Spinner>Checking…</Spinner> : 'Continue'}</PrimaryButton>
          </div>
        </div>
      )}

      {phase === 'form' && (
        <div key={`step-${step}`} className="assess-rise pt-8 sm:pt-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">Week {week} check-in</p>
          <h2 className="mt-2 text-[28px] font-semibold tracking-tight sm:text-3xl">{section?.title ?? 'Progress photos'}</h2>

          {section ? (
            <QuestionList questions={section.questions} answers={answers} errors={errors} onChange={setAnswer} />
          ) : (
            <div className="mt-8">
              <p className="mb-3 text-[15px] leading-relaxed text-neutral-600">Front, side and back, same spot and light as last time if you can. Optional. Only your coach can see them.</p>
              <PhotoPicker photos={photos} onChange={setPhotos} />
            </div>
          )}

          <input ref={honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px] h-0 w-0 opacity-0" />
          {Object.keys(errors).length > 0 && <p className="mt-8 text-sm text-red-600" role="alert">Please answer the highlighted questions before continuing.</p>}
          {errorBox}

          <div className="mt-8 flex items-center gap-3">
            <BackButton onClick={back} disabled={busy} />
            {step < total - 1 ? (
              <PrimaryButton onClick={next}>Continue</PrimaryButton>
            ) : (
              <PrimaryButton onClick={section ? () => { const errs = validateSection(section, answers); if (Object.keys(errs).length) { setErrors(errs); return; } submit(); } : submit} disabled={busy}>
                {busy ? <Spinner>Sending…</Spinner> : 'Send my check-in'}
              </PrimaryButton>
            )}
          </div>
        </div>
      )}

      {phase === 'done' && (
        <div className="assess-rise pt-16 sm:pt-24">
          <CheckMark />
          <h1 className="mt-7 text-[40px] font-semibold leading-tight tracking-tight sm:text-5xl">Got it.</h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-neutral-600">See you Thursday.</p>
        </div>
      )}
    </P2027Shell>
  );
}
