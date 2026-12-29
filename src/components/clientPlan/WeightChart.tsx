import { useState } from 'react';
import { shortDate } from '@/lib/clientPlan/week';
import styles from './plan.module.css';

const [W, H, L, R, T, B] = [340, 170, 34, 14, 26, 24];
const time = (day: string) => Date.parse(`${day}T12:00:00Z`);

/** One number over time, one line. Slide a finger along it to read any day. */
export default function WeightChart({ points, goal = null, unit = 'kg', about = 'Your weight' }: { points: { day: string; kg: number }[]; goal?: number | null; unit?: string; about?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const kgs = points.map((p) => p.kg);
  // The goal joins the scale only when it's near enough not to flatten the line.
  const near = goal !== null && Math.abs(goal - kgs.at(-1)!) <= Math.max(4, (Math.max(...kgs) - Math.min(...kgs)) * 2) ? goal : null;
  const all = near === null ? kgs : [...kgs, near];
  // Always at least 4 kg tall, so a normal day-to-day wobble looks like one.
  const mid = (Math.max(...all) + Math.min(...all)) / 2;
  const half = Math.max(2, (Math.max(...all) - Math.min(...all)) / 2 + 0.5);
  const [lo, hi] = [mid - half, mid + half];
  const [t0, t1] = [time(points[0].day), time(points.at(-1)!.day)];
  const x = (day: string) => L + ((time(day) - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (kg: number) => T + ((hi - kg) / (hi - lo)) * (H - T - B);
  const step = half > 100 ? 50 : half > 40 ? 20 : half > 15 ? 10 : half > 6 ? 5 : half > 3 ? 2 : 1;
  const lines = Array.from({ length: 40 }, (_, i) => (Math.ceil(lo / step) + i) * step).filter((k) => k <= hi);
  const pick = at ?? points.length - 1;
  const p = points[pick];
  // The label sits above the line on both sides, so it never covers it.
  const top = Math.min(...points.slice(Math.max(0, pick - 1), pick + 2).map((q) => y(q.kg)));
  const read = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setAt(points.reduce((best, q, i) => (Math.abs(x(q.day) - px) < Math.abs(x(points[best].day) - px) ? i : best), 0));
  };
  return (
    <svg className={styles.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${about}, from ${points[0].kg} ${unit} on ${shortDate(points[0].day)} to ${points.at(-1)!.kg} ${unit} on ${shortDate(points.at(-1)!.day)}`}
      onPointerMove={read} onPointerDown={read} onPointerLeave={() => setAt(null)}>
      {lines.map((k) => <g key={k}><line x1={L} x2={W - R} y1={y(k)} y2={y(k)} /><text x={L - 7} y={y(k) + 4} textAnchor="end">{k}</text></g>)}
      {near !== null && <g data-goal><line x1={L} x2={W - R} y1={y(near)} y2={y(near)} /><text x={W - R} y={y(near) - 5} textAnchor="end">Goal</text></g>}
      <polyline points={points.map((q) => `${x(q.day)},${y(q.kg)}`).join(' ')} />
      {points.map((q, i) => <circle key={q.day} cx={x(q.day)} cy={y(q.kg)} r={i === pick ? 6 : 4} />)}
      <text data-read x={Math.min(W - R - 34, Math.max(L + 34, x(p.day)))} y={Math.max(14, top - 12)} textAnchor="middle">{p.kg} {unit}</text>
      <text x={L} y={H - 5}>{shortDate(points[0].day)}</text>
      {t1 > t0 && <text x={W - R} y={H - 5} textAnchor="end">{shortDate(points.at(-1)!.day)}</text>}
      {at !== null && at > 0 && at < points.length - 1 && <text x={x(p.day)} y={H - 5} textAnchor="middle" data-day>{shortDate(p.day)}</text>}
    </svg>
  );
}
