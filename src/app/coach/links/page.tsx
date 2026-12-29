import ShareLinkRow from '@/components/coach/ShareLinkRow';
import { AGREEMENT_LINKS, B2B_GROUPS, COMMUNITY_LINKS, P2027_LINKS, PAYMENT_LINKS, SHARE_LINKS } from '@/lib/shareLinks';

// Coach-only (role guard lives in coach/layout.tsx). The list is in lib/shareLinks.ts.
export const metadata = { title: 'Share links · Vitality' };

export default function LinksPage() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-6 page-fade-in">
      <h1 className="mb-4 text-h1 font-semibold">Share links</h1>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {SHARE_LINKS.map((l) => <ShareLinkRow key={l.id} link={l} />)}
      </ul>

      <h2 className="mb-1 mt-8 text-base font-semibold">Vitality B2B</h2>
      <p className="text-xs text-neutral-400">Payment links and agreements for business partners. Full branding is a separate payment.</p>
      {B2B_GROUPS.map((g) => (
        <div key={g.title} className="mt-4">
          <h3 className="text-sm font-semibold">{g.title}</h3>
          {g.note && <p className="text-xs text-neutral-400">{g.note}</p>}
          <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-surface">
            {g.links.map((l) => <ShareLinkRow key={l.id} link={l} />)}
          </ul>
        </div>
      ))}

      <h2 className="mb-1 mt-8 text-base font-semibold">Vitality Reinvention Programme</h2>
      <p className="mb-3 text-xs text-neutral-400">Everything for the 12-week group programme in one place.</p>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {P2027_LINKS.map((l) => <ShareLinkRow key={l.id} link={l} />)}
      </ul>

      <h2 className="mb-1 mt-8 text-base font-semibold">Vitality community</h2>
      <p className="mb-3 text-xs text-neutral-400">The free community: a check-up on how people are doing, and the WhatsApp group anyone can join.</p>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {COMMUNITY_LINKS.map((l) => <ShareLinkRow key={l.id} link={l} />)}
      </ul>

      <h2 className="mb-1 mt-8 text-base font-semibold">1-1 coaching agreements</h2>
      <p className="mb-3 text-xs text-neutral-400">The agreement a new 1-1 client signs, by package length.</p>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {AGREEMENT_LINKS.map((l) => <ShareLinkRow key={l.id} link={l} />)}
      </ul>

      <h2 className="mb-1 mt-8 text-base font-semibold">Payment links</h2>
      <p className="mb-3 text-xs text-neutral-400">Stripe checkout pages — send one to a client when they&rsquo;re ready to pay.</p>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {PAYMENT_LINKS.map((l) => <ShareLinkRow key={l.id} link={l} />)}
      </ul>
    </div>
  );
}
