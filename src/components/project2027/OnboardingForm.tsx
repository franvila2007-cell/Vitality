'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSectionedForm } from '@/components/assessment/useSectionedForm';
import { QuestionList } from '@/components/assessment/fields';
import { ONBOARDING_SECTIONS } from '@/lib/project2027/questions';
import { P2027_END, P2027_START, prettyDate } from '@/lib/project2027/config';
import { PhotoPicker, uploadPhotos, type Photos } from './photos';
import { BackButton, CheckMark, P2027Shell, PrimaryButton, Spinner, StepBar } from './shell';

const SECTIONS = ONBOARDING_SECTIONS;
const TOTAL = SECTIONS.length;

// Project 2027 onboarding: the /assessment form engine and look, with a photo
// step in "Your starting point" and two required consent boxes at the end.
// Rendered client-only (see OnboardingLoader) so saved progress can be read
// from localStorage on first render.
export default function OnboardingForm() {
  const [photos, setPhotos] = useState<Photos>({});
  const {
    step, section, progress, answers, errors, submitting, submitError, done, resumed, honeypot,
    setAnswer, next, back, submit,
  } = useSectionedForm({
    sections: SECTIONS,
    storageKey: 'vitality-p2027-onboarding-v1',
    endpoint: '/api/project-2027/onboarding',
    needsConfirm: false,
    prepare: async (submissionId) => ({ photoPaths: await uploadPhotos({ kind: 'onboarding', submissionId, photos }) }),
  });

  return (
    <P2027Shell stickyBar={step > 0 && !done && section ? <StepBar label={`Step ${step} of ${TOTAL}`} title={section.title} progress={progress} /> : null}>
      {done ? (
        <Success />
      ) : step === 0 ? (
        <Welcome onStart={next} resumed={resumed} />
      ) : section ? (
        <div key={section.id} className="assess-rise pt-8 sm:pt-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">Step {step}</p>
          <h2 className="mt-2 text-[28px] font-semibold tracking-tight sm:text-3xl">{section.title}</h2>
          {resumed && <p className="mt-3 text-sm text-neutral-500">Welcome back. We saved your progress.</p>}
          {section.intro && (
            <p className="mt-5 rounded-2xl border border-brand/15 bg-brand-light/60 px-4 py-3.5 text-sm leading-relaxed text-brand-dark">{section.intro}</p>
          )}

          {section.id === 'consent' ? (
            <div className="mt-8 flex flex-col gap-4">
              <p className="text-[15px] leading-relaxed text-neutral-600">Both boxes are needed to join. Your health answers are only ever seen by your coach.</p>
              {section.questions.map((q) => (
                <ConsentBox
                  key={q.id}
                  id={q.id}
                  checked={answers[q.id] === q.options![0]}
                  error={errors[q.id]}
                  onChange={(on) => setAnswer(q.id, on ? q.options![0] : '')}
                >
                  {q.id === 'consent_terms'
                    ? <>I agree to the Vitality Reinvention Programme <Link href="/reinvention/terms" target="_blank" className="font-medium text-brand-dark underline underline-offset-2">terms</Link>.</>
                    : q.label + '.'}
                </ConsentBox>
              ))}
            </div>
          ) : (
            <QuestionList questions={section.questions} answers={answers} errors={errors} onChange={setAnswer} />
          )}

          {section.id === 'body' && (
            <div className="mt-8">
              <span className="block text-[15px] font-medium leading-snug text-neutral-900">
                Progress photos <span className="ml-1.5 text-xs font-normal text-neutral-400">optional</span>
              </span>
              <p className="mt-1 mb-3 text-sm leading-relaxed text-neutral-500">Front, side and back. Relaxed, good light, fitted clothes. Only your coach can see them.</p>
              <PhotoPicker photos={photos} onChange={setPhotos} />
            </div>
          )}

          {/* Honeypot: hidden from people, filled in by spam bots. */}
          <input ref={honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px] h-0 w-0 opacity-0" />

          {Object.keys(errors).length > 0 && <p className="mt-8 text-sm text-red-600" role="alert">Please answer the highlighted questions before continuing.</p>}
          {submitError && <p className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{submitError}</p>}

          <div className="mt-8 flex items-center gap-3">
            <BackButton onClick={back} disabled={submitting} />
            {step < TOTAL ? (
              <PrimaryButton onClick={next}>Continue</PrimaryButton>
            ) : (
              <PrimaryButton onClick={submit} disabled={submitting}>
                {submitting ? <Spinner>Submitting…</Spinner> : 'Join the programme'}
              </PrimaryButton>
            )}
          </div>
        </div>
      ) : null}
    </P2027Shell>
  );
}

function ConsentBox({ id, checked, error, onChange, children }: { id: string; checked: boolean; error?: string; onChange: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <div id={`q-${id}`}>
      <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${error ? 'border-red-300' : checked ? 'border-brand' : 'border-neutral-200'}`}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" />
        <span className="text-sm leading-relaxed text-neutral-700">{children}</span>
      </label>
      {error && <p className="mt-2 text-sm text-red-600">Please tick this box to join.</p>}
    </div>
  );
}

function Welcome({ onStart, resumed }: { onStart: () => void; resumed: boolean }) {
  return (
    <div className="assess-rise pt-14 sm:pt-20">
      <h1 className="text-[40px] font-semibold leading-[1.05] tracking-tight sm:text-5xl">
        Welcome to the <span className="assess-gradient bg-clip-text text-transparent">Vitality Reinvention Programme.</span>
      </h1>
      <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-neutral-600">
        12 weeks, {prettyDate(P2027_START)} to {prettyDate(P2027_END)}, with a small group and your coach. Tell us where you&apos;re starting from so we can build your plan around you.
      </p>
      <div className="mt-8 grid grid-cols-3 gap-3 text-center">
        {[['~8', 'minutes'], [String(TOTAL), 'short steps'], ['Auto', 'saves as you go']].map(([big, small]) => (
          <div key={small} className="rounded-2xl border border-neutral-100 bg-white px-2 py-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-neutral-900">{big}</div>
            <div className="mt-0.5 text-xs text-neutral-500">{small}</div>
          </div>
        ))}
      </div>
      <div className="mt-10 flex">
        <PrimaryButton onClick={onStart}>{resumed ? 'Continue where I left off' : 'Start my onboarding'}</PrimaryButton>
      </div>
      <p className="mt-4 text-center text-xs text-neutral-400">Your answers are private and only shared with your coach.</p>
    </div>
  );
}

function Success() {
  return (
    <div className="assess-rise pt-16 sm:pt-24">
      <CheckMark />
      <h1 className="mt-7 text-[40px] font-semibold leading-tight tracking-tight sm:text-5xl">Welcome to the Vitality Reinvention Programme.</h1>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-neutral-600">
        We&apos;ll add you to the group and your meal plan is on its way within 7 days.
      </p>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-neutral-600">
        <b className="font-semibold text-[#1c2449]">Check your email.</b> We&apos;re sending you a link to set up your Vitality app, where you track your food and weight. If it doesn&apos;t show up in a few minutes, look in your spam folder.
      </p>
    </div>
  );
}
