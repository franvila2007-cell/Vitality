'use client';

import { useState } from 'react';
import { BANDS, type Band, type Bands } from '@/lib/clientPlan/foodCosts';

const LABEL: Record<Band, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/** Every food with its usual cost. A tap saves straight away, and goes back if it can't. */
export default function FoodCosts({ foods, groups, start }: { foods: { id: string; name: string; group: string }[]; groups: string[]; start: Bands }) {
  const [bands, setBands] = useState(start);
  const [error, setError] = useState('');
  const pick = async (id: string, band: Band) => {
    const before = bands[id];
    if (before === band) return;
    setError('');
    setBands((b) => ({ ...b, [id]: band }));
    const res = await fetch('/api/coach/food-costs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ food: id, band }) }).catch(() => null);
    if (res?.ok) return;
    setBands((b) => (b[id] === band ? { ...b, [id]: before } : b));
    setError('That didn’t save. Try again.');
  };
  return (
    <div>
      <p role="status" className="min-h-5 text-sm text-status-bad-text">{error}</p>
      {groups.map((g) => (
        <section key={g} className="mb-6">
          <h2 className="mb-1 text-sm font-semibold">{g}</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-white">
            {foods.filter((f) => f.group === g).map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                <span className="text-sm first-letter:uppercase">{f.name}</span>
                <span role="group" aria-label={f.name} className="flex gap-1">
                  {BANDS.map((b) => (
                    <button key={b} aria-pressed={bands[f.id] === b} onClick={() => pick(f.id, b)} className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${bands[f.id] === b ? 'border-brand bg-brand text-white' : 'border-border hover:bg-neutral-50'}`}>{LABEL[b]}</button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
