import { useRef, useState } from 'react';
import { boxLabels, getOut, prepFor, prepJobs, type PrepJob } from '@/lib/clientPlan/prep';
import type { ClientPlan } from '@/lib/clientPlan/plan';
import { dayName, plusDays } from '@/lib/clientPlan/week';
import { clock } from './CookMode';
import { useAwake, usePeople } from './onPhone';
import { amount, CloseButton, Photo, Sheet } from './parts';
import styles from './plan.module.css';

export type PrepTimer = { recipeKey: string; step: number; left: number };
const jobId = (j: PrepJob) => (j.kind === 'step' ? `${j.recipe.key}|${j.step}` : j.kind === 'chop' ? j.id : j.kind);

/** The whole prep session on one screen at a time, with every timer in sight. */
export default function PrepMode({ plan, span, at, timers, onTimer, onStopTimer, onJob, onFinish, onClose }: {
  plan: ClientPlan; span: 1 | 2; /** the job to open on */ at: string | null;
  timers: PrepTimer[]; onTimer: (recipeKey: string, step: number, minutes: number) => void; onStopTimer: (recipeKey: string, step: number) => void;
  /** where they are now, to come back to */ onJob: (id: string) => void;
  /** everything that was cooked and chopped */ onFinish: (done: string[]) => void; onClose: () => void;
}) {
  const [people] = usePeople();
  // As it was when they started: a meal ticked off meanwhile doesn't move the jobs under their hands.
  const [prep] = useState(() => prepFor(plan, span));
  const jobs = prepJobs(prep, people);
  const [n, setN] = useState(() => Math.max(0, jobs.findIndex((j) => jobId(j) === at)));
  const text = useRef<HTMLDivElement>(null);
  useAwake();
  const job = jobs[n];
  if (!job) return null;
  const last = n === jobs.length - 1;
  const go = (to: number) => { setN(to); onJob(jobId(jobs[to])); text.current?.scrollTo(0, 0); };
  const cover = job.kind === 'step' ? job.recipe : prep.ahead[0]?.recipe ?? null;
  const here = job.kind === 'step' ? timers.find((t) => t.recipeKey === job.recipe.key && t.step === job.step) : undefined;
  const others = timers.filter((t) => t !== here);
  const day = (d: string) => (d === plusDays(plan.today, 1) ? 'Tomorrow' : dayName(d));
  return (
    <Sheet label="Meal prep" onClose={onClose} className={styles.cook}>
      <div className={styles.cover}>{cover && <Photo recipe={cover} first sizes="100vw" />}</div>
      <div className={styles.cookTop}>
        <div className={styles.progress} role="progressbar" aria-label="Your prep" aria-valuemin={1} aria-valuemax={jobs.length} aria-valuenow={n + 1}><i data-on style={{ flexGrow: n + 1 }} /><i style={{ flexGrow: jobs.length - n - 1 }} /></div>
        <div className={styles.cookBar}><p>Job {n + 1} of {jobs.length}</p><CloseButton onClick={onClose} /></div>
        {others.length > 0 && (
          <div className={styles.cooking}>
            {others.map((t) => {
              const to = jobs.findIndex((j) => j.kind === 'step' && j.recipe.key === t.recipeKey && j.step === t.step);
              const name = plan.recipes.find((r) => r.key === t.recipeKey)?.name ?? '';
              return <button key={`${t.recipeKey}${t.step}`} data-done={t.left <= 0} onClick={() => to >= 0 && go(to)}><span>{name}</span><b>{t.left > 0 ? clock(t.left) : 'Time’s up'}</b></button>;
            })}
          </div>
        )}
      </div>
      <div className={styles.cookText} ref={text}>
        {job.kind === 'out' && <><h2>Get everything out</h2><ul className={styles.ingredients}>{getOut(prep, people).map((i) => <li key={i.id}><span>{i.name}</span><b>{amount(i.grams)}</b></li>)}</ul></>}
        {job.kind === 'step' && (
          <>
            <h2>{job.recipe.name}<small>{job.portions} {job.portions === 1 ? 'portion' : 'portions'}, step {job.step + 1} of {job.of}</small></h2>
            <p key={n} aria-live="polite" data-long={job.text.length > 110}>{job.text}</p>
            {job.minutes !== null && (here ? (
              <div className={styles.running} data-done={here.left <= 0} role="timer">
                <strong>{here.left > 0 ? clock(here.left) : 'Time’s up'}</strong>
                <button onClick={() => onStopTimer(job.recipe.key, job.step)}>{here.left > 0 ? 'Cancel timer' : 'OK'}</button>
              </div>
            ) : <button className={styles.timer} onClick={() => onTimer(job.recipe.key, job.step, job.minutes!)}>Start {job.minutes} minute timer</button>)}
          </>
        )}
        {job.kind === 'chop' && <><h2>{job.meanwhile ? 'While that cooks' : 'Wash and chop'}<small>For the meals you’ll make fresh</small></h2><p key={n} aria-live="polite">{`Wash and chop ${amount(job.grams)} of ${job.name.toLowerCase()}.`}</p></>}
        {job.kind === 'box' && (
          <>
            <h2>Box it and write this on top<small>Let it cool, then into the fridge within 2 hours. Rice within 1 hour.</small></h2>
            <ul className={styles.boxes}>{boxLabels(plan, prep, people).map((b) => <li key={b.key}><b>{b.name}</b><span>{day(b.day)}’s {b.slot}{b.boxes > 1 && `, ${b.boxes} boxes`}</span><i>Eat by {dayName(b.eatBy)}</i></li>)}</ul>
          </>
        )}
      </div>
      <div className={styles.cookActs}>
        <button disabled={n === 0} onClick={() => go(n - 1)}>Back</button>
        <button className={styles.cookNext} onClick={() => (last ? onFinish([...prep.ahead.map((a) => a.recipe.key), ...prep.chop.map((c) => c.id)]) : go(n + 1))}>{last ? 'All done' : 'Next job'}</button>
      </div>
    </Sheet>
  );
}
