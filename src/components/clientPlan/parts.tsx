'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClientRecipe } from '@/lib/clientPlan/plan';
import styles from './plan.module.css';

export const num = (n: number) => n.toLocaleString('en-GB');
export const amount = (g: number | null) => (g === null ? 'a little' : g >= 1000 ? `${Number((g / 1000).toFixed(2))} kg` : `${num(Math.round(g))} g`);

const ICONS = {
  clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v4.5l3 2',
  refresh: 'M19 12a7 7 0 1 1-2.1-5M19 4v4h-4',
  tick: 'M5.5 12.5l4.3 4.3L18.5 8',
  cross: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  left: 'M14.5 6l-6 6 6 6',
  right: 'M9.5 6l6 6-6 6',
  plus: 'M12 5.5v13M5.5 12h13',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  pin: 'M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
  heart: 'M12 19.5S4.5 15 4.5 9.6A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.2C19.5 15 12 19.5 12 19.5z',
};
const TAB_ICONS = {
  today: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  kitchen: 'M5 10h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2.5 12H5M19 12h2.5M9 7V4.5M12 7V4.5M15 7V4.5',
  progress: 'M4 18l5-6 4 3 7-9M15 6h5v5',
  shop: 'M4 9h16l-1.4 9.2a2 2 0 0 1-2 1.8H7.4a2 2 0 0 1-2-1.8zM8.5 9l2-5M15.5 9l-2-5',
};
export type Tab = keyof typeof TAB_ICONS;
const TABS: { key: Tab; label: string }[] = [{ key: 'today', label: 'Today' }, { key: 'kitchen', label: 'My kitchen' }, { key: 'shop', label: 'Shopping' }, { key: 'progress', label: 'Progress' }];

/** The four parts of the page, always at the bottom of the screen. */
export const TabBar = ({ tab, busy, onPick }: { tab: Tab; /** recipes are being written */ busy: boolean; onPick: (t: Tab) => void }) => (
  <nav className={styles.tabs} aria-label="Sections">
    <div>
      {TABS.map((t) => (
        <button key={t.key} aria-current={tab === t.key ? 'page' : undefined} onClick={() => onPick(t.key)}>
          <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden><path d={TAB_ICONS[t.key]} /></svg>{t.label}
          {t.key === 'kitchen' && busy && <i aria-label="Writing your recipes" role="img" />}
        </button>
      ))}
    </div>
  </nav>
);

export const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden><path d={ICONS[name]} /></svg>;
export const CloseButton = ({ onClick }: { onClick: () => void }) => <button className={styles.close} aria-label="Close" onClick={onClick}><Icon name="cross" /></button>;

export const Logo = () => (
  <span className={styles.logo}>
    <Image src="/vitality-logo.png" alt="" width={389} height={309} unoptimized loading="eager" />Vitality
  </span>
);

/** The website's two-tone headline: the main food in black, the rest in aqua. */
export function DishName({ name }: { name: string }) {
  const cut = name.search(/ (with|and|in|on) /);
  return cut < 0 ? <>{name}</> : <>{name.slice(0, cut)}<em>{name.slice(cut)}</em></>;
}

/** The approved photo of a dish, or a plain fill when there is none. Fills its (positioned) parent. */
export function Photo({ recipe, sizes, first, alt = '', tag }: { recipe: ClientRecipe | null; sizes: string; first?: boolean; alt?: string; /** says so on the picture when it shows a similar dish */ tag?: boolean }) {
  // If resizing the photo ever fails, show the stored file as it is.
  const [raw, setRaw] = useState(false);
  if (!recipe) return <span className={styles.out}>Eating out</span>;
  if (!recipe.photo && recipe.kitchen?.looking) return <span className={`${styles.out} ${styles.noPhoto} ${styles.seeking}`}><span>Finding the photo</span></span>;
  if (!recipe.photo) return <span className={`${styles.out} ${styles.noPhoto}`}><span>{recipe.name}</span></span>;
  return <>{tag && recipe.similar && <span className={styles.similar}>Similar dish</span>}<Image src={recipe.photo} alt={alt} fill draggable={false} sizes={sizes} loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : 'auto'} unoptimized={raw} onError={() => setRaw(true)} /></>;
}

/** A number that rolls to its new value. */
export function Rolling({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);
  useEffect(() => {
    const from = at.current;
    if (from === value) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function roll(t) {
      const p = still ? 1 : Math.min(1, Math.max(0, (t - start) / 450));
      at.current = Math.round(from + (value - from) * (1 - (1 - p) ** 3));
      setShown(at.current);
      if (p < 1) frame = requestAnimationFrame(roll);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{num(shown)}</>;
}

/** A modal layer: slides up on a phone, sits in the middle on a bigger screen. */
export function Sheet({ label, onClose, className = '', children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // Start on the sheet itself, so no button lights up as if it were chosen.
    d.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref} tabIndex={-1} aria-label={label} className={`${styles.sheet} ${className}`}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {children}
    </dialog>
  );
}
