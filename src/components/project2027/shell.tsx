import Image from 'next/image';

// Layout pieces shared by the Project 2027 pages: the same page frame, header,
// buttons and success mark as /assessment.

export function P2027Shell({ children, stickyBar }: { children: React.ReactNode; stickyBar?: React.ReactNode }) {
  return (
    <div className="p2027-theme relative min-h-screen w-full bg-[#fbfdfd] text-neutral-900">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(62,212,174,0.16),transparent_60%),radial-gradient(ellipse_at_top_right,rgba(22,150,138,0.12),transparent_55%)]" />
      <header className="relative mx-auto flex max-w-2xl items-center gap-3 px-5 pt-6 sm:pt-10">
        <Image src="/vitality-logo.png" alt="" width={30} height={24} priority />
        <div className="leading-none">
          <div className="text-[15px] font-semibold tracking-[0.28em] text-neutral-900">VITALITY</div>
          <div className="mt-1 text-[10px] font-medium tracking-[0.3em] text-brand">PROJECT 2027</div>
        </div>
      </header>
      {stickyBar}
      <main className="relative mx-auto max-w-2xl px-5 pb-24">{children}</main>
    </div>
  );
}

export function StepBar({ label, title, progress }: { label: string; title: string; progress: number }) {
  return (
    <div className="sticky top-0 z-20 mt-4 border-b border-neutral-100 bg-white/85 backdrop-blur-md">
      <div className="mx-auto max-w-2xl px-5 py-3">
        <div className="mb-2 flex items-baseline justify-between text-xs">
          <span className="font-medium text-neutral-700"><span className="text-neutral-400">{label} · </span>{title}</span>
          <span className="tabular-nums text-neutral-400">{progress}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="assess-gradient h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${Math.max(progress, 3)}%` }} />
        </div>
      </div>
    </div>
  );
}

export function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="assess-gradient h-14 flex-1 rounded-2xl px-6 text-[15px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(22,150,138,0.55)] transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
    >
      {children}
    </button>
  );
}

export function BackButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="h-14 rounded-2xl px-5 text-sm font-medium text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-40">
      Back
    </button>
  );
}

export function Spinner({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center justify-center gap-2">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
      {children}
    </span>
  );
}

export function CheckMark() {
  return (
    <div className="assess-gradient flex h-14 w-14 items-center justify-center rounded-full shadow-[0_10px_30px_-10px_rgba(22,150,138,0.7)]">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </div>
  );
}
