'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClientRecipe } from '@/lib/clientPlan/plan';
import styles from './plan.module.css';

export const num = (n: number) => n.toLocaleString('en-GB');
export const amount = (g: number | null) => (g === null ? 'a little' : g >= 1000 ? `${Number((g / 1000).toFixed(2))} kg` : `${num(Math.round(g))} g`);

export const Tick = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M5.5 12.5l4.3 4.3L18.5 8" /></svg>;
const Cross = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M6.500 6.500l11 11M17.500 6.500l-11 11" /></svg>;
export const CloseButton = ({ onClick }: { onClick: () => void }) => <button className={styles.close} aria-label="Close" onClick={onClick}><Cross /></button>;

/** The approved photo of a dish, or a plain tile when eating out. Fills its (positioned) parent. */
export function Photo({ recipe, sizes, first, alt = '' }: { recipe: ClientRecipe | null; sizes: string; first?: boolean; alt?: string }) {
  // If resizing the photo ever fails, show the stored file as it is.
  const [raw, setRaw] = useState(false);
  if (!recipe) return <span className={styles.out}>Eating out</span>;
  if (!recipe.photo) return <span className={styles.out} />;
  return <Image src={recipe.photo} alt={alt} fill sizes={sizes} loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : 'auto'} unoptimized={raw} onError={() => setRaw(true)} />;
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
