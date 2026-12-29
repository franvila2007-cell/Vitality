'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { budgetSwaps, levelOfEuro, type Level } from '@/lib/clientPlan/budget';
import { answered, chargeOf, isHigher, isSized, roughKcal, type ChargeTier, type Sized } from '@/lib/clientPlan/charge';
import type { Cooking, CookTime } from '@/lib/mealPlan/cooking';
import { EXTRA, hadOf, plannedMeal, usuals, type Had, type HadItem } from '@/lib/clientPlan/log';
import { canMake, EATING_OUT, plannedKcal, type ClientMeal, type ClientPlan, type Rating, type TrainingTime } from '@/lib/clientPlan/plan';
import type { CheckIn } from '@/lib/clientPlan/progress';
import type { ReadMeal } from '@/lib/clientPlan/readMeal';
import { euro, plateCost, shoppingList } from '@/lib/clientPlan/shopping';
import { lastPaid, paidFor, RECEIPT } from '@/lib/clientPlan/spend';
import type { Kind, Routine, Session } from '@/lib/clientPlan/training';
import { maltaToday, plusDays, shortDate } from '@/lib/clientPlan/week';
import type { Point } from '@/lib/shops/near';
import AreaForm from './AreaForm';
import { keep, prepKey } from './onPhone';
import PrepMode from './PrepMode';
import { openBell, ring } from './bell';
import BrandsSheet from './BrandsSheet';
import { Cheer } from './Charge';
import CookMode, { clock } from './CookMode';
import DayView, { DayStrip } from './DayView';
import EatOutSheet from './EatOutSheet';
import InstallHint from './InstallHint';
import Kitchen from './Kitchen';
import { PriceSheet, WeighSheet } from './LogSheets';
import NextDays from './NextDays';
import { CloseButton, Logo, Sheet, TabBar, type Tab } from './parts';
import PlanClosed from './PlanClosed';
import Progress from './Progress';
import RecipeSheet from './RecipeSheet';
import Shopping from './Shopping';
import SwapsSheet from './SwapsSheet';
import TimeSheet from './TimeSheet';
import TrackSheet from './TrackSheet';
import WeightChart from './WeightChart';
import Welcome from './Welcome';
import Workout, { LiftSheet } from './Workout';
import styles from './plan.module.css';

// The client's private plan page: today, their kitchen and their shopping. Changes show at once and save in the
// background, one at a time and in order; if one can't be saved it's undone.

type Slot = ClientMeal['slot'];
type Layer = { type: 'area' } | { type: 'time'; slots: Slot[]; day: string } | { type: 'price'; week: string; ingredient: string; name: string } | { type: 'lift'; name: string } | { type: 'brands'; week: string; ingredient: string } | { type: 'swaps'; week: string } | { type: 'view'; recipeKey: string } | { type: 'recipe'; day: string; slot: Slot } | { type: 'other'; day: string; slot: Slot } | { type: 'order'; day: string; slot: Slot } | { type: 'extra'; day: string } | { type: 'train'; day: string; /** one that was saved, to change it */ kind?: Kind } | { type: 'weigh' } | { type: 'prep'; span: 1 | 2; at: string | null } | { type: 'cook'; day: string; slot: Slot; step: number };
/** The 'day' of a timer that belongs to the meal prep */
const PREP = 'prep';
type Timer = { id: string; day: string; slot: Slot; recipeKey: string; step: number; endsAt: number };
export type PlanActions = {
  open: (layer: Layer) => void;
  /** Puts a day's meal on the table */
  show: (day: string, slot: Slot) => void;
  swap: (day: string, slot: Slot, choice: string) => void;
  eat: (day: string, slot: Slot, eaten: boolean) => void;
  /** Had something else, or skipped it; null undoes it */
  other: (day: string, slot: Slot, size: Sized | null) => void;
  /** What they really had; for a meal out that's the planned meal */
  had: (day: string, slot: Slot, items: HadItem[]) => void;
  /** The day's snacks and drinks, the whole list */
  extra: (day: string, items: HadItem[]) => void;
  /** What they'll order, eating out */
  order: (day: string, slot: Slot, order: string) => void;
  /** Works out typed food; null when it couldn't be reached */
  read: (text: string) => Promise<ReadMeal | null>;
  /** lost: it couldn't be saved */
  trained: (s: Session, lost: () => void) => void;
  untrained: (day: string, kind: Kind) => void;
  /** Their saved workouts, the whole list */
  routines: (list: Routine[]) => void;
  rate: (recipeKey: string, rating: Rating | null) => void;
  water: (day: string, glasses: number) => void;
  paid: (week: string, ingredient: string, cents: number | null) => void;
  weigh: (kg: number) => void;
  train: (when: TrainingTime) => void;
  /** Foods always at home and loved, as food keys */
  kitchen: (have: string[], love: string[]) => void;
  /** Writes four new options for each of these meals from what's at home */
  make: (slots: Slot[]) => void;
  /** Asks how long they have, then writes four new options for each meal. My kitchen first when we don't know what's at home. */
  fresh: (slots: Slot[], day?: string) => void;
  cooking: (level: Cooking) => void;
  time: (time: CookTime) => void;
  checkin: (c: Omit<CheckIn, 'day'>) => void;
  goal: (kg: number | null) => void;
  /** The brand to buy at a shop; null is the cheapest */
  brand: (shop: string, ingredient: string, name: string | null) => void;
  /** Their town and budget. Where they stand stays on this phone, until the page closes. */
  area: (area: { town: string; budget: Level; euro: number | null }, here: Point | null) => void;
  shop: (id: string) => void;
  buy: (week: string, ingredient: string, bought: boolean) => void;
};

/** What to show when a day is opened: its next meal, or its first once every meal is logged. */
const nextSlot = (plan: ClientPlan, date: string): Slot => {
  const { meals } = plan.days.find((d) => d.date === date)!;
  return (meals.find((m) => !answered(m)) ?? meals[0]).slot;
};

export default function PlanApp({ token, initial, welcome, className = '' }: { token: string; initial: ClientPlan; /** first time on this phone */ welcome: boolean; className?: string }) {
  const [plan, setPlan] = useState(initial);
  const [greeting, setGreeting] = useState(welcome);
  const [asking, setAsking] = useState(false);
  const [kitchenFor, setKitchenFor] = useState<'every' | null>(null);
  const [here, setHere] = useState<Point | null>(null);
  const [view, setView] = useState(() => ({ date: initial.today, slot: nextSlot(initial, initial.today) }));
  const [tab, setTab] = useState<Tab>('today');
  const [closed, setClosed] = useState(false);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const [cheer, setCheer] = useState<{ tier: ChargeTier } | null>(null);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const changes = useRef(0);
  // Per meal while plates are spinning: what the server last had, and what the client landed on.
  const saved = useRef(new Map<string, string>());
  const wanted = useRef(new Map<string, string>());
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

  const send = useCallback((body: object, undo?: () => void, check?: { skip: () => boolean; ok: () => void }, /** show the server's own words when it says no */ says = false) => {
    changes.current++;
    queue.current = queue.current.then(async () => {
      if (check?.skip()) return;
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true, signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (res?.ok) check?.ok();
      if (res?.ok || !undo) return;
      if (res?.status === 404) return setClosed(true);
      undo();
      const why = res?.status === 400 && says ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null;
      setToast({ text: why ?? (res?.status === 400 ? 'Your plan has changed. Please try again.' : 'That didn’t save. Check your connection and try again.') });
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

  // Recipes being written, or just written and waiting for their photos: look again every few seconds.
  const photosDue = useRef(0);
  const making = plan.kitchen.making.length > 0;
  const bare = plan.recipes.some((r) => r.kitchen?.made === plan.today && r.kitchen.looking);
  useEffect(() => { if (making) photosDue.current = Date.now() + 8 * 60_000; }, [making]);
  useEffect(() => {
    if (!making && !bare) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible' && (making || Date.now() < photosDue.current)) refresh(); }, 4000);
    return () => clearInterval(t);
  }, [making, bare, refresh]);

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

  const mealAt = (day: string, slot: Slot) => plan.days.find((d) => d.date === day)!.meals.find((m) => m.slot === slot)!;

  /** What happened with a meal: shown at once, cheered if it lifts the day to a new tier, put back if it can't be saved. */
  const log = (day: string, slot: Slot, now: Pick<ClientMeal, 'eaten' | 'other' | 'had'>, body: object) => {
    const { meals } = plan.days.find((d) => d.date === day)!;
    const { eaten, other, had } = meals.find((m) => m.slot === slot)!;
    const tier = chargeOf(meals.map((m) => (m.slot === slot ? { ...m, ...now } : m)));
    change(day, slot, (m) => ({ ...m, ...now }));
    setCheer(tier && isHigher(tier, chargeOf(meals)) ? { tier } : null);
    send({ ...body, day, slot }, () => {
      change(day, slot, (m) => (m.eaten === now.eaten && m.other === now.other ? { ...m, eaten, other, had } : m));
      setCheer(null);
    });
  };

  // Progress counts every meal ever logged, which only the server knows.
  const pickTab = (t: Tab) => { setTab(t); setKitchenFor(null); window.scrollTo(0, 0); if (t === 'progress') refresh(); };
  const latestKitchen = useRef(0);
  const act: PlanActions = {
    open,
    show: (date, slot) => setView({ date, slot }),
    // Every plate it stops on shows at once; plates only passed over on the way are never sent.
    swap: (day, slot, choice) => {
      const key = `${day}|${slot}`;
      const { choice: from, order } = mealAt(day, slot);
      if (!saved.current.has(key)) saved.current.set(key, from);
      wanted.current.set(key, choice);
      change(day, slot, (m) => ({ ...m, choice, order: null }));
      send({ action: 'swap', day, slot, choice }, () => {
        const back = saved.current.get(key) ?? from;
        change(day, slot, (m) => (m.choice === choice ? { ...m, choice: back, order: back === from ? order : null } : m));
      }, { skip: () => wanted.current.get(key) !== choice, ok: () => saved.current.set(key, choice) });
    },
    eat: (day, slot, eaten) => {
      // Let the ring charge, then bring the next meal to the table.
      const next = eaten && plan.days.find((d) => d.date === day)!.meals.find((m) => !answered(m) && m.slot !== slot);
      if (next) setTimeout(() => setView((v) => (v.date === day && v.slot === slot ? { date: day, slot: next.slot } : v)), 1100);
      log(day, slot, { eaten, other: null, had: eaten ? plannedMeal(plan, mealAt(day, slot)) : null }, { action: 'eat', eaten });
    },
    other: (day, slot, size) => log(day, slot, { eaten: false, had: null, other: size && { size, note: null, kcal: roughKcal(plannedKcal(plan, mealAt(day, slot)), size) } }, { action: 'other', size, note: '' }),
    had: (day, slot, items) => {
      const had = hadOf(items);
      const asPlanned = mealAt(day, slot).choice === EATING_OUT;
      log(day, slot, { eaten: asPlanned, had, other: asPlanned ? null : { size: 'tracked', note: null, kcal: had.kcal } }, { action: 'had', items });
    },
    extra: (day, items) => {
      const before = plan.days.find((d) => d.date === day)!.extra;
      const set = (extra: Had | null) => setPlan((p) => ({ ...p, days: p.days.map((d) => (d.date === day ? { ...d, extra } : d)) }));
      set(items.length ? hadOf(items) : null);
      send({ action: 'had', day, slot: EXTRA, items }, () => set(before));
    },
    order: (day, slot, order) => {
      const { choice, order: before } = mealAt(day, slot);
      change(day, slot, (m) => ({ ...m, choice: EATING_OUT, order }));
      send({ action: 'order', day, slot, order }, () => change(day, slot, (m) => (m.order === order ? { ...m, choice, order: before } : m)));
    },
    read: async (text) => {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'read_meal', text }), signal: AbortSignal.timeout(20_000) }).catch(() => null);
      return res?.ok ? ((await res.json().catch(() => null)) as ReadMeal | null) : null;
    },
    trained: (s, lost) => {
      const before = plan.sessions;
      setPlan((p) => ({ ...p, sessions: [...p.sessions.filter((x) => x.day !== s.day || x.kind !== s.kind), s].sort((a, b) => a.day.localeCompare(b.day)) }));
      send({ action: 'trained', ...s }, () => { setPlan((p) => ({ ...p, sessions: before })); lost(); }, undefined, true);
    },
    untrained: (day, kind) => {
      const before = plan.sessions;
      setPlan((p) => ({ ...p, sessions: p.sessions.filter((x) => x.day !== day || x.kind !== kind) }));
      send({ action: 'untrained', day, kind }, () => setPlan((p) => ({ ...p, sessions: before })));
    },
    routines: (routines) => {
      const before = plan.routines;
      setPlan((p) => ({ ...p, routines }));
      send({ action: 'routines', routines }, () => setPlan((p) => ({ ...p, routines: before })), undefined, true);
    },
    rate: (key, rating) => {
      const { name, rating: before } = plan.recipes.find((r) => r.key === key)!;
      const set = (v: Rating | null) => setPlan((p) => ({ ...p, recipes: p.recipes.map((r) => (r.name === name ? { ...r, rating: v } : r)) }));
      set(rating);
      setToast({ text: rating === 'love' ? 'Added to your favourites' : rating === 'no' ? 'Got it. We’ll leave it out from now on.' : 'Taken back' });
      send({ action: 'rate', recipe: key, rating }, () => set(before));
      // The days ahead change when a dish goes or comes back.
      if (rating !== 'love') refresh();
    },
    water: (day, water) => {
      const before = plan.days.find((d) => d.date === day)!.water;
      const set = (n: number) => setPlan((p) => ({ ...p, days: p.days.map((d) => (d.date === day ? { ...d, water: n } : d)) }));
      const key = `water|${day}`;
      if (!saved.current.has(key)) saved.current.set(key, String(before));
      wanted.current.set(key, String(water));
      set(water);
      // Tapped a few times in a row: only the last number is sent.
      send({ action: 'water', day, glasses: water }, () => set(Number(saved.current.get(key) ?? before)), { skip: () => wanted.current.get(key) !== String(water), ok: () => saved.current.set(key, String(water)) });
    },
    paid: (week, ingredient, cents) => {
      const key = `${week}|${ingredient}`;
      const [paid, bought] = [plan.paid, plan.bought];
      setPlan((p) => { const rest = Object.fromEntries(Object.entries(p.paid).filter(([k]) => k !== key)); return { ...p, paid: cents === null ? rest : { ...rest, [key]: cents }, bought: cents === null || ingredient === RECEIPT ? p.bought : [...new Set([...p.bought, key])] }; });
      send({ action: 'paid', week, ingredient, cents }, () => setPlan((p) => ({ ...p, paid, bought })), undefined, true);
    },
    weigh: (kg) => {
      const { checkins } = plan.progress;
      const now = checkins.find((c) => c.day === plan.today) ?? { day: plan.today, hunger: null, energy: null };
      const set = (list: CheckIn[]) => setPlan((p) => ({ ...p, progress: { ...p.progress, checkins: list } }));
      set([...checkins.filter((c) => c.day !== plan.today), { ...now, kg }]);
      send({ action: 'weigh', kg }, () => set(checkins), { skip: () => false, ok: () => setToast({ text: 'Weight saved' }) }, true);
    },
    train: (training) => {
      const before = plan.training;
      setPlan((p) => ({ ...p, training }));
      send({ action: 'training', training }, () => setPlan((p) => (p.training === training ? { ...p, training: before } : p)));
    },
    // Ticked in quick succession: only the last list is sent.
    kitchen: (have, love) => {
      const { have: h, love: l, updated } = plan.kitchen;
      const mine = ++latestKitchen.current;
      setPlan((p) => ({ ...p, kitchen: { ...p.kitchen, have, love, updated: p.today } }));
      send({ action: 'kitchen', have, love }, () => { if (mine === latestKitchen.current) setPlan((p) => ({ ...p, kitchen: { ...p.kitchen, have: h, love: l, updated } })); },
        { skip: () => mine !== latestKitchen.current, ok: () => {} });
    },
    make: (slots) => {
      const { kitchen } = plan;
      // What's on screen is what we cook from, also when they changed nothing.
      send({ action: 'kitchen', have: kitchen.have, love: kitchen.love });
      setPlan((p) => ({ ...p, kitchen: { ...p.kitchen, making: [...p.kitchen.making, ...slots], failed: p.kitchen.failed.filter((s) => !slots.includes(s)), left: Math.max(0, p.kitchen.left - slots.length), updated: p.today } }));
      send({ action: 'cook_from_kitchen', slot: slots }, () => setPlan((p) => ({ ...p, kitchen: { ...p.kitchen, making: p.kitchen.making.filter((s) => !slots.includes(s)), left: kitchen.left } })), undefined, true);
    },
    fresh: (slots, day = plan.today) => {
      if (plan.kitchen.updated && canMake(plan.kitchen)) return open({ type: 'time', slots, day });
      pickTab('kitchen');
      if (slots.length > 1) setKitchenFor('every');
      setToast({ text: 'Tell us what’s at home first' });
    },
    cooking: (cooking) => {
      const before = plan.kitchen.cooking;
      setPlan((p) => ({ ...p, kitchen: { ...p.kitchen, cooking } }));
      send({ action: 'cooking', level: cooking }, () => setPlan((p) => (p.kitchen.cooking === cooking ? { ...p, kitchen: { ...p.kitchen, cooking: before } } : p)));
    },
    time: (time) => {
      const before = plan.kitchen.time;
      setPlan((p) => ({ ...p, kitchen: { ...p.kitchen, time } }));
      send({ action: 'time', time }, () => setPlan((p) => (p.kitchen.time === time ? { ...p, kitchen: { ...p.kitchen, time: before } } : p)));
    },
    checkin: (c) => {
      const before = plan.progress;
      const checkins = [...before.checkins.filter((x) => x.day !== plan.today), { day: plan.today, ...c }];
      setPlan((p) => ({ ...p, progress: { ...p.progress, checkins } }));
      send({ action: 'checkin', ...c }, () => setPlan((p) => ({ ...p, progress: { ...p.progress, checkins: before.checkins } })), { skip: () => false, ok: () => setToast({ text: 'Check-in saved' }) }, true);
    },
    goal: (goalKg) => {
      const before = plan.progress.goalKg;
      setPlan((p) => ({ ...p, progress: { ...p.progress, goalKg } }));
      send({ action: 'goal', kg: goalKg }, () => setPlan((p) => ({ ...p, progress: { ...p.progress, goalKg: before } })), undefined, true);
    },
    brand: (shopId, ingredient, name) => {
      const before = plan.shops.find((s) => s.id === shopId)?.picked?.[ingredient] ?? null;
      const set = (n: string | null) => setPlan((p) => ({ ...p, shops: p.shops.map((s) => (s.id !== shopId ? s : { ...s, picked: Object.fromEntries([...Object.entries(s.picked ?? {}).filter(([k]) => k !== ingredient), ...(n ? [[ingredient, n]] : [])]) })) }));
      set(name);
      send({ action: 'brand', shop: shopId, ingredient, name }, () => set(before));
    },
    area: (next, at) => {
      const before = plan.area;
      const area = { ...next, budget: next.euro === null ? next.budget : levelOfEuro(next.euro) };
      setPlan((p) => ({ ...p, area }));
      setHere(at);
      send({ action: 'area', ...next }, () => setPlan((p) => (p.area === area ? { ...p, area: before } : p)), undefined, true);
    },
    shop: (shopId) => {
      const before = plan.shopId;
      setPlan((p) => ({ ...p, shopId }));
      send({ action: 'shop', shop: shopId }, () => setPlan((p) => (p.shopId === shopId ? { ...p, shopId: before } : p)));
    },
    buy: (week, ingredient, bought) => {
      const key = `${week}|${ingredient}`;
      const set = (on: boolean) => setPlan((p) => ({ ...p, bought: on ? [...new Set([...p.bought, key])] : p.bought.filter((k) => k !== key) }));
      set(bought);
      send({ action: 'bought', week, ingredient, bought }, () => set(!bought));
    },
  };

  // ── timers ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!timers.length) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [timers.length]);
  useEffect(() => {
    const wait = timers.filter((t) => t.endsAt > Date.now()).map((t) => setTimeout(ring, t.endsAt - Date.now()));
    return () => wait.forEach(clearTimeout);
  }, [timers]);
  const startTimer = useCallback((t: Omit<Timer, 'id' | 'endsAt'>, minutes: number) => {
    openBell();
    setNow(Date.now());
    setTimers((all) => [...all, { ...t, id: `${t.day}|${t.slot}|${t.recipeKey}|${t.step}`, endsAt: Date.now() + minutes * 60_000 }]);
  }, []);
  const stopTimer = (id: string) => setTimers((all) => all.filter((t) => t.id !== id));

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 3600);
    return () => clearTimeout(t);
  }, [cheer]);

  if (closed) return <PlanClosed className={className} />;

  const shop = plan.shops.find((s) => s.id === plan.shopId);
  const costOf = (r: ClientPlan['recipes'][number]) => { const c = shop ? plateCost(shop, r) : null; return c === null ? null : `About ${euro(c)} a plate at ${shop!.name}`; };
  const cooking = layers.some((l) => l.type === 'cook' || l.type === 'prep');
  const soonest = cooking ? undefined : [...timers].sort((a, b) => a.endsAt - b.endsAt)[0];

  if (greeting) {
    return (
      <div className={`${styles.page} ${className}`}>
        <Welcome plan={plan} onStart={() => {
          // Remembered on this phone only, so the server can skip the welcome next time.
          document.cookie = `plan-welcomed=1; path=/plan/${token}; max-age=31536000; samesite=lax`;
          setGreeting(false);
          setAsking(!plan.area.town);
          window.scrollTo(0, 0);
        }} />
      </div>
    );
  }

  const header = (
    <header className={styles.top}>
      <div><Logo /><p>Hi {plan.firstName}</p></div>
      <p><b>Premium meal plan</b>Approved by your coach. Shopping powered by AI.</p>
    </header>
  );

  if (asking) {
    return (
      <div className={`${styles.page} ${className}`}>
        {header}
        <main className={`${styles.section} ${styles.setup}`}>
          <h1>Two quick <em>questions.</em></h1>
          <p className={styles.lead}>We’ll find the shops near you and help your food fit your budget.</p>
          <AreaForm area={plan.area} button="Find my shops" onSave={(a, at) => { act.area(a, at); setAsking(false); pickTab('shop'); }} />
          <button className={styles.link} onClick={() => { setAsking(false); window.scrollTo(0, 0); }}>Skip for now</button>
        </main>
      </div>
    );
  }

  return (
    <div className={`${styles.page} ${className}`}>
      {header}
      <main>
        {tab === 'today' && (
          <>
            <DayStrip plan={plan} date={view.date} onPick={(date) => setView({ date, slot: nextSlot(plan, date) })} />
            <DayView plan={plan} date={view.date} slot={view.slot} cheer={!!cheer} act={act} />
            <InstallHint />
            <NextDays plan={plan} act={act} />
          </>
        )}
        {tab === 'kitchen' && <Kitchen plan={plan} first={kitchenFor ?? view.slot} act={act} />}
        {tab === 'progress' && <Progress plan={plan} act={act} />}
        {tab === 'shop' && <Shopping plan={plan} act={act} url={url} here={here} />}
      </main>
      <footer className={styles.foot}><Logo /><p>Truth. Simplicity. Health.</p></footer>

      {layers.map((l, i) => {
        if (l.type === 'area') {
          return (
            <Sheet key={i} label="Your town and budget" onClose={() => close()} className={styles.areaSheet}>
              <CloseButton onClick={() => close()} />
              <h2>Your town <em>and budget</em></h2>
              <AreaForm area={plan.area} button="Save" onSave={(a, at) => { close(); act.area(a, at); }} />
            </Sheet>
          );
        }
        if (l.type === 'time') {
          const all = l.slots.length > 1;
          return <TimeSheet key={i} meal={all ? null : l.slots[0]} note={all ? `Four new options each for ${l.slots.join(', ').replace(/, ([^,]*)$/, ' and $1')}, from what’s at home.` : undefined} time={plan.kitchen.time} onClose={() => close()} onPick={(t) => { close(); act.time(t); act.make(l.slots); }} />;
        }
        if (l.type === 'swaps') {
          const swaps = budgetSwaps(plan, l.week, plan.area.budget, shop ?? null);
          const use = (s: (typeof swaps)[number]) => act.swap(s.day, s.slot, s.to.key);
          return <SwapsSheet key={i} swaps={swaps} onSwap={use} onClose={() => close()} onAll={() => { swaps.forEach(use); close(); setToast({ text: 'Your list is updated' }); }} />;
        }
        if (l.type === 'brands') {
          const item = shoppingList(plan, l.week).find((x) => x.id === l.ingredient);
          return item ? <BrandsSheet key={i} item={item} shops={plan.shops} shopId={plan.shopId} onPick={(s, n) => act.brand(s, item.id, n)} onClose={() => close()} /> : null;
        }
        if (l.type === 'view') {
          const recipe = plan.recipes.find((r) => r.key === l.recipeKey);
          if (!recipe) return null;
          const { slot } = recipe;
          // Today's meal while it's still to come, else tomorrow's.
          const free = !answered(plan.days.find((d) => d.date === plan.today)!.meals.find((m) => m.slot === slot)!);
          const day = free ? plan.today : plusDays(plan.today, 1);
          return (
            <RecipeSheet key={i} recipe={recipe} label={plan.slots.find((s) => s.slot === slot)!.label} cost={costOf(recipe)} onClose={() => close()} onCook={() => {}} onRate={(v) => act.rate(recipe.key, v)}
              use={{ label: free ? `Have it for ${slot} today` : `Have it for ${slot} tomorrow`, onUse: () => { act.swap(day, slot, recipe.key); setView({ date: day, slot }); pickTab('today'); close(layers.length); } }} />
          );
        }
        if (l.type === 'weigh') return <WeighSheet key={i} plan={plan} onClose={() => close()} onSave={(kg) => { close(); act.weigh(kg); }} />;
        if (l.type === 'train') return <Workout key={i} plan={plan} act={act} day={l.day} kind={l.kind} onClose={() => close()} />;
        if (l.type === 'lift') return <LiftSheet key={i} plan={plan} name={l.name} onClose={() => close()} chart={(points, unit) => <WeightChart points={points.map((p) => ({ day: p.day, kg: p.n }))} unit={unit} about={l.name} />} />;
        if (l.type === 'price') {
          const last = lastPaid(plan.paid, l.week, l.ingredient);
          const receipt = l.ingredient === RECEIPT;
          return (
            <PriceSheet key={i} eyebrow={receipt ? 'Your receipt' : 'What you paid'} title={receipt ? <>The whole <em>shop</em></> : <>{l.name}</>} cents={paidFor(plan.paid, l.week, l.ingredient)} onClose={() => close()}
              help={last ? `${receipt ? 'The last time' : 'Last time'}: ${euro(last.cents)}, week of ${shortDate(last.week)}.` : receipt ? 'The total at the bottom of your receipt.' : 'The price on your receipt. We’ll remember it for next time.'}
              onSave={(cents) => { close(); act.paid(l.week, l.ingredient, cents); }} />
          );
        }
        if (l.type === 'prep') {
          const key = prepKey(plan.today);
          return (
            <PrepMode key={i} plan={plan} span={l.span} at={l.at} onClose={() => close()}
              timers={timers.filter((t) => t.day === PREP).map((t) => ({ recipeKey: t.recipeKey, step: t.step, left: t.endsAt - now }))}
              onTimer={(recipeKey, step, minutes) => startTimer({ day: PREP, slot: 'dinner', recipeKey, step }, minutes)}
              onStopTimer={(recipeKey, step) => stopTimer(`${PREP}|dinner|${recipeKey}|${step}`)}
              onJob={(id) => keep(`${key}-at`, id)}
              onFinish={(done) => { keep(key, JSON.stringify(done)); keep(`${key}-at`, null); setTimers((all) => all.filter((t) => t.day !== PREP)); close(); setToast({ text: 'All prepared. Well done.' }); }} />
          );
        }
        if (l.type === 'extra') {
          return (
            <TrackSheet key={i} eyebrow="Snacks and drinks" title={<>Add it, <em>enjoy it.</em></>} start={plan.days.find((d) => d.date === l.day)?.extra?.items ?? []} usuals={usuals(plan)} read={act.read} onClose={() => close()}
              onSave={(items) => { close(); act.extra(l.day, items); }} />
          );
        }
        const meal = plan.days.find((d) => d.date === l.day)?.meals.find((m) => m.slot === l.slot);
        const recipe = plan.recipes.find((r) => r.key === meal?.choice);
        const label = plan.slots.find((s) => s.slot === l.slot)?.label ?? '';
        if (!meal) return null;
        if (l.type === 'other') {
          return (
            <TrackSheet key={i} eyebrow={label} title={meal.choice === EATING_OUT ? <>What did you <em>have?</em></> : <>Had something else? <em>No problem.</em></>} start={meal.had?.items ?? []} usuals={usuals(plan)} read={act.read} onClose={() => close()}
              sizes={meal.choice === EATING_OUT ? undefined : { current: isSized(meal.other?.size) ? meal.other.size : null, onPick: (size) => { close(); act.other(l.day, l.slot, size); } }}
              onSave={(items) => { close(); act.had(l.day, l.slot, items); }} />
          );
        }
        if (l.type === 'order') return <EatOutSheet key={i} plan={plan} slot={l.slot} order={meal.order} onClose={() => close()} onPick={(o) => { close(); act.order(l.day, l.slot, o); }} />;
        if (!recipe) return null;
        if (l.type === 'recipe') {
          return (
            <RecipeSheet key={i} recipe={recipe} label={label} cost={costOf(recipe)} onClose={() => close()} onRate={(v) => act.rate(recipe.key, v)}
              onCook={() => open({ type: 'cook', day: l.day, slot: l.slot, step: 0 })} />
          );
        }
        const id = (step: number) => `${l.day}|${l.slot}|${recipe.key}|${step}`;
        return (
          <CookMode key={i} recipe={recipe} startAt={l.step} onClose={() => close()}
            timeLeft={(step) => { const t = timers.find((x) => x.id === id(step)); return t ? t.endsAt - now : null; }}
            onTimer={(step, minutes) => startTimer({ day: l.day, slot: l.slot, recipeKey: recipe.key, step }, minutes)}
            onStopTimer={(step) => stopTimer(id(step))}
            onFinish={() => { close(layers.length); setTimers((all) => all.filter((t) => t.day === PREP)); setToast({ text: 'Enjoy your meal' }); }} />
        );
      })}

      {soonest && (
        <button className={styles.pill} onClick={() => {
          if (soonest.day === PREP) return open({ type: 'prep', span: 2, at: `${soonest.recipeKey}|${soonest.step}` });
          const meal = plan.days.find((d) => d.date === soonest.day)?.meals.find((m) => m.slot === soonest.slot);
          // Swapped since the timer started: there's no step to go back to.
          if (meal?.choice === soonest.recipeKey) open({ type: 'cook', day: soonest.day, slot: soonest.slot, step: soonest.step });
          else stopTimer(soonest.id);
        }}>
          {soonest.endsAt > now ? <>Timer <b>{clock(soonest.endsAt - now)}</b></> : <b>Time’s up</b>}
        </button>
      )}
      <TabBar tab={tab} busy={making} onPick={pickTab} />
      <Cheer tier={cheer?.tier ?? null} />
      <p className={styles.toast} role="status" data-on={!!toast}>{toast?.text}</p>
    </div>
  );
}
