import { useState } from 'react';
import { NOTE_MAX, OTHER_LABEL, OTHER_SIZES, type OtherSize } from '@/lib/clientPlan/charge';
import type { ClientMeal } from '@/lib/clientPlan/plan';
import { CloseButton, Sheet } from './parts';
import styles from './plan.module.css';

/** "I had something else": how big it was, and a note if they like. */
export default function OtherSheet({ label, current, onSave, onClose }: {
  label: string; current: ClientMeal['other']; onSave: (size: OtherSize, note: string) => void; onClose: () => void;
}) {
  const [size, setSize] = useState<OtherSize | null>(current?.size ?? null);
  const [note, setNote] = useState(current?.note ?? '');
  return (
    <Sheet label="I had something else" onClose={onClose} className={styles.other}>
      <CloseButton onClick={onClose} />
      <form onSubmit={(e) => { e.preventDefault(); if (size) onSave(size, note.trim()); }}>
        <p className={styles.eyebrow}>{label}</p>
        <h2>Had something else? <em>No problem.</em></h2>
        <p>Compared to the meal we planned, it was:</p>
        <div role="group" aria-label="Compared to the planned meal">
          {OTHER_SIZES.map((s) => <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>{OTHER_LABEL[s]}</button>)}
        </div>
        <label>Add a short note, if you like
          <input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} enterKeyHint="done" autoComplete="off" />
        </label>
        <small>Your coach can see this.</small>
        <div className={styles.acts}><button className={styles.primary} disabled={!size}>Log it</button></div>
      </form>
    </Sheet>
  );
}
