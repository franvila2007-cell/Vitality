'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Re-portions an approved Vitality plan for the client's new weight. */
export default function PortionsButton({ planId, kcal }: { planId: string; kcal: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/coach/meal-plans/plan/${planId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'portions', kcal }) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (res?.ok) router.refresh();
    else setError(body?.error ?? 'That didn’t save. Try again.');
  };
  return (
    <div className="mt-2">
      <button onClick={go} disabled={busy} className="rounded-lg bg-brand-dark px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Updating…' : `Update portions to ${kcal.toLocaleString('en-GB')} kcal`}</button>
      <p className="mt-1 text-2xs text-neutral-500">Same dishes, new amounts. Their page and shopping list change straight away.</p>
      {error && <p role="alert" className="mt-1 text-sm text-status-bad-text">{error}</p>}
    </div>
  );
}
