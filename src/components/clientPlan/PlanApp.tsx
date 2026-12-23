'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { type ClientMeal, type ClientPlan, type TrainingTime } from '@/lib/clientPlan/plan';
import { maltaToday } from '@/lib/clientPlan/week';
import CookMode, { clock } from './CookMode';
import DayView, { DayStrip } from './DayView';
import NextDays from './NextDays';
import { Logo } from './parts';
import PlanClosed from './PlanClosed';
import RecipeSheet from './RecipeSheet';
import Welcome from './Welcome';
import styles from './plan.module.css';

// The client's private plan page: one screen, no menus. Changes show at once and save in the
// background, one at a time and in order; if one can't be saved it's undone.

type Slot = ClientMeal['slot'];
type Layer = { type: 'recipe'; day: string; slot: Slot } | { type: 'cook'; day: string; slot: Slot; step: number };
type Timer = { id: string; day: string; slot: Slot; recipeKey: string; step: number; endsAt: number };
export type PlanActions = {
  open: (layer: Layer) => void;
  /** Puts a day's meal on the table */
  show: (day: string, slot: Slot) => void;
  swap: (day: string, slot: Slot, choice: string) => void;
  eat: (day: string, slot: Slot, eaten: boolean) => void;
  train: (when: TrainingTime) => void;
};

/** What to show when a day is opened: its next meal, or its first once everything is eaten. */
const nextSlot = (plan: ClientPlan, date: string): Slot => {
  const { meals } = plan.days.find((d) => d.date === date)!;
  return (meals.find((m) => !m.eaten) ?? meals[0]).slot;
};

/** Three short notes. The audio is opened by the tap that starts the timer, which phones require. */
function ring(audio: AudioContext | null) {
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  if (!audio) return;
  audio.resume().catch(() => {});
  [0, 0.35, 0.7].forEach((at) => {
    const [osc, gain] = [audio.createOscillator(), audio.createGain()];
    osc.frequency.value = 880;
    const t = audio.currentTime + at;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  });
}

export default function PlanApp({ token, initial, welcome, className = '' }: { token: string; initial: ClientPlan; /** first time on this phone */ welcome: boolean; className?: string }) {
  const [plan, setPlan] = useState(initial);
  const [greeting, setGreeting] = useState(welcome);
  const [view, setView] = useState(() => ({ date: initial.today, slot: nextSlot(initial, initial.today) }));
  const [closed, setClosed] = useState(false);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const changes = useRef(0);
  // Per meal while plates are spinning: what the server last had, and what the client landed on.
  const saved = useRef(new Map<string, string>());
  const wanted = useRef(new Map<string, string>());
  const audio = useRef<AudioContext | null>(null);
  const today = useRef(initial.today);
  const slotNow = useRef(view.slot);
  useEffect(() => { slotNow.current = view.slot; }, [view.slot]);
  const url = `/api/plan/${token}`;

  // ── saving and refreshing ─────────────────────────────────────────────────
  const refresh = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const at = changes.current;
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (res?.status === 404) return setClosed(true);
      const body = res?.ok ? await res.json().catch(() => null) : null;
      // Something was tapped meanwhile: keep the screen as it is, the next refresh catches up.
      if (!body || changes.current !== at) return;
      const next = body.plan as ClientPlan;
      saved.current.clear();
      setPlan(next);
      // A new day has started, or the week moved on: put today back on the table.
      if (next.today !== today.current || !next.days[0].meals.some((m) => m.slot === slotNow.current)) setView({ date: next.today, slot: nextSlot(next, next.today) });
      today.current = next.today;
    });
  }, [url]);

  const send = useCallback((body: object, undo?: () => void, check?: { skip: () => boolean; ok: () => void }) => {
    changes.current++;
    queue.current = queue.current.then(async () => {
      if (check?.skip()) return;
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true, signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (res?.ok) check?.ok();
      if (res?.ok || !undo) return;
      if (res?.status === 404) return setClosed(true);
      undo();
      setToast({ text: res?.status === 400 ? 'Your plan has changed. Please try again.' : 'That didn’t save. Check your connection and try again.' });
      if (res?.status === 400) refresh();
    });
  }, [url, refresh]);

  useEffect(() => { send({ action: 'open' }); }, [send]);
  useEffect(() => {
    // A new day starts at midnight in Malta; coming back to the page picks up changes from another device.
    const newDay = setInterval(() => { if (maltaToday() !== plan.today) refresh(); }, 30_000);
    const back = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(newDay); document.removeEventListener('visibilitychange', back); };
  }, [plan.today, refresh]);

  // ── layers: each one is a step in the phone's history, so the back button closes it ──
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setLayers((l) => l.slice(0, Number(e.state?.planLayers ?? 0)));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const open = (layer: Layer) => {
    window.history.pushState({ planLayers: layers.length + 1 }, '');
    setLayers([...layers, layer]);
  };
  const close = (n = 1) => window.history.go(-n);

  // ── what the client does ──────────────────────────────────────────────────
  const change = (day: string, slot: Slot, f: (m: ClientMeal) => ClientMeal) =>
    setPlan((p) => ({ ...p, days: p.days.map((d) => (d.date !== day ? d : { ...d, meals: d.meals.map((m) => (m.slot === slot ? f(m) : m)) })) }));

  const act: PlanActions = {
    open,
    show: (date, slot) => setView({ date, slot }),
    // Every plate it stops on shows at once; plates only passed over on the way are never sent.
    swap: (day, slot, choice) => {
      const key = `${day}|${slot}`;
      const from = plan.days.find((d) => d.date === day)!.meals.find((m) => m.slot === slot)!.choice;
      if (!saved.current.has(key)) saved.current.set(key, from);
      wanted.current.set(key, choice);
      change(day, slot, (m) => ({ ...m, choice }));
      send({ action: 'swap', day, slot, choice }, () => {
        const back = saved.current.get(key) ?? from;
        change(day, slot, (m) => (m.choice === choice ? { ...m, choice: back } : m));
      }, { skip: () => wanted.current.get(key) !== choice, ok: () => saved.current.set(key, choice) });
    },
    eat: (day, slot, eaten) => {
      change(day, slot, (m) => ({ ...m, eaten }));
      // Let the ring fill, then bring the next meal to the table.
      const next = eaten && plan.days.find((d) => d.date === day)!.meals.find((m) => !m.eaten && m.slot !== slot);
      if (next) setTimeout(() => setView((v) => (v.date === day && v.slot === slot ? { date: day, slot: next.slot } : v)), 1100);
      send({ action: 'eat', day, slot, eaten }, () => change(day, slot, (m) => (m.eaten === eaten ? { ...m, eaten: !eaten } : m)));
    },
    train: (training) => {
      const before = plan.training;
      setPlan((p) => ({ ...p, training }));
      send({ action: 'training', training }, () => setPlan((p) => (p.training === training ? { ...p, training: before } : p)));
    },
  };

  // ── timers ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!timers.length) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [timers.length]);
  useEffect(() => {
    const wait = timers.filter((t) => t.endsAt > Date.now()).map((t) => setTimeout(() => ring(audio.current), t.endsAt - Date.now()));
    return () => wait.forEach(clearTimeout);
  }, [timers]);
  const startTimer = useCallback((t: Omit<Timer, 'id' | 'endsAt'>, minutes: number) => {
    try { audio.current ??= new AudioContext(); audio.current.resume().catch(() => {}); } catch { /* no sound on this device: the screen still says when time is up */ }
    setNow(Date.now());
    setTimers((all) => [...all, { ...t, id: `${t.day}|${t.slot}|${t.recipeKey}|${t.step}`, endsAt: Date.now() + minutes * 60_000 }]);
  }, []);
  const stopTimer = (id: string) => setTimers((all) => all.filter((t) => t.id !== id));

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  if (closed) return <PlanClosed className={className} />;

  const cooking = layers.some((l) => l.type === 'cook');
  const soonest = cooking ? undefined : [...timers].sort((a, b) => a.endsAt - b.endsAt)[0];

  if (greeting) {
    return (
      <div className={`${styles.page} ${className}`}>
        <Welcome plan={plan} onStart={() => {
          // Remembered on this phone only, so the server can skip the welcome next time.
          document.cookie = `plan-welcomed=1; path=/plan/${token}; max-age=31536000; samesite=lax`;
          setGreeting(false);
          window.scrollTo(0, 0);
        }} />
      </div>
    );
  }

  return (
    <div className={`${styles.page} ${className}`}>
      <header className={styles.top}><Logo /><p>Hi {plan.firstName}</p></header>
      <main>
        <DayStrip plan={plan} date={view.date} onPick={(date) => setView({ date, slot: nextSlot(plan, date) })} />
        <DayView plan={plan} date={view.date} slot={view.slot} act={act} />
        <NextDays plan={plan} act={act} />
      </main>
      <footer className={styles.foot}><Logo /><p>Truth. Simplicity. Health.</p></footer>

      {layers.map((l, i) => {
        const meal = plan.days.find((d) => d.date === l.day)?.meals.find((m) => m.slot === l.slot);
        const recipe = plan.recipes.find((r) => r.key === meal?.choice);
        const label = plan.slots.find((s) => s.slot === l.slot)?.label ?? '';
        if (!meal) return null;
        if (!recipe) return null;
        if (l.type === 'recipe') {
          return (
            <RecipeSheet key={i} recipe={recipe} label={label} onClose={() => close()}
              onCook={() => open({ type: 'cook', day: l.day, slot: l.slot, step: 0 })} />
          );
        }
        const id = (step: number) => `${l.day}|${l.slot}|${recipe.key}|${step}`;
        return (
          <CookMode key={i} recipe={recipe} startAt={l.step} onClose={() => close()}
            timeLeft={(step) => { const t = timers.find((x) => x.id === id(step)); return t ? t.endsAt - now : null; }}
            onTimer={(step, minutes) => startTimer({ day: l.day, slot: l.slot, recipeKey: recipe.key, step }, minutes)}
            onStopTimer={(step) => stopTimer(id(step))}
            onFinish={() => { close(layers.length); setTimers([]); setToast({ text: 'Enjoy your meal' }); }} />
        );
      })}

      {soonest && (
        <button className={styles.pill} onClick={() => {
          const meal = plan.days.find((d) => d.date === soonest.day)?.meals.find((m) => m.slot === soonest.slot);
          // Swapped since the timer started: there's no step to go back to.
          if (meal?.choice === soonest.recipeKey) open({ type: 'cook', day: soonest.day, slot: soonest.slot, step: soonest.step });
          else stopTimer(soonest.id);
        }}>
          {soonest.endsAt > now ? <>Timer <b>{clock(soonest.endsAt - now)}</b></> : <b>Time’s up</b>}
        </button>
      )}
      <p className={styles.toast} role="status" data-on={!!toast}>{toast?.text}</p>
    </div>
  );
}
