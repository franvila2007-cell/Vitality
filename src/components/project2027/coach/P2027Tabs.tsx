import Link from 'next/link';

// Switch between the two Project 2027 coach views.
export default function P2027Tabs({ active }: { active: 'members' | 'checkins' }) {
  const tab = (on: boolean) => `rounded-full px-3 py-1.5 text-xs font-medium ${on ? 'bg-brand text-white' : 'text-neutral-500 hover:text-neutral-800'}`;
  return (
    <nav className="mb-4 inline-flex items-center gap-1 rounded-full border border-border p-0.5">
      <Link href="/coach/project-2027" className={tab(active === 'members')}>Members</Link>
      <Link href="/coach/project-2027/check-ins" className={tab(active === 'checkins')}>Check-ins this week</Link>
    </nav>
  );
}
