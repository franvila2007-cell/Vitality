'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { countUnseen, SEEN_EVENT } from '@/lib/project2027/unseen';

// Top-level switch in the coach header: the existing client area, the CRM, the
// calendar, the Foods page (teach Vitto brands and products), or the Links page
// (every form the coach shares).
export default function CoachNav({ followUpsDue, newForms }: { followUpsDue: number; newForms: number }) {
  const pathname = usePathname();
  // New Reinvention forms: kept fresh while the app stays open (every minute,
  // on coming back to the tab, and as soon as a form is opened).
  const [unseen, setUnseen] = useState(newForms);
  useEffect(() => {
    const supabase = createClient();
    let live = true;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const n = await countUnseen(supabase);
      if (live && n !== null) setUnseen(n);
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener(SEEN_EVENT, check);
    return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener(SEEN_EVENT, check); };
  }, []);
  const inCrm = pathname.startsWith('/coach/crm');
  const inFoods = pathname.startsWith('/coach/foods');
  const inCalendar = pathname.startsWith('/coach/calendar');
  const inLinks = pathname.startsWith('/coach/links');
  const in2027 = pathname.startsWith('/coach/project-2027');
  const pill = (on: boolean) =>
    `flex flex-1 items-center justify-center gap-1.5 rounded-full px-1.5 py-1.5 text-xs font-medium sm:flex-none sm:px-3 ${on ? 'bg-brand text-white' : 'text-neutral-500 hover:text-neutral-800'}`;
  return (
    <nav className="order-last flex w-full items-center gap-1 rounded-full border border-border p-0.5 sm:order-none sm:w-auto">
      <Link href="/coach" className={pill(!inCrm && !inFoods && !inCalendar && !inLinks && !in2027)}>Clients</Link>
      <Link href="/coach/crm" className={pill(inCrm)}>
        CRM
        {followUpsDue > 0 && (
          <span className={`min-w-4 rounded-full px-1 text-center text-3xs font-semibold leading-4 ${inCrm ? 'bg-white text-brand-dark' : 'bg-ibf-red text-white'}`}>{followUpsDue}</span>
        )}
      </Link>
      <Link href="/coach/calendar" className={pill(inCalendar)}>Calendar</Link>
      <Link href="/coach/foods" className={pill(inFoods)}>Foods</Link>
      <Link href="/coach/links" className={pill(inLinks)}>Links</Link>
      <Link href="/coach/project-2027" className={`relative ${pill(in2027)}`} title="Vitality Reinvention Programme">
        <span className="sm:hidden">Reinv.</span><span className="hidden sm:inline">Reinvention</span>
        {unseen > 0 && (
          <span aria-label={`${unseen} new`} className={`absolute -right-0.5 -top-1.5 min-w-4 sm:static rounded-full px-1 text-center text-3xs font-semibold leading-4 ${in2027 ? 'bg-white text-brand-dark' : 'bg-ibf-red text-white'}`}>{unseen}</span>
        )}
      </Link>
    </nav>
  );
}
