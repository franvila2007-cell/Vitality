// Which shops are near a client, and when they're open. All of it runs on their
// phone: where they stand is never sent or saved, only the town they pick. Pure.
import { maltaToday, weekday } from '@/lib/clientPlan/week';
import { CENTRES, islandOf } from './towns';

export type Point = [lat: number, lng: number];
/** A branch as the client's page gets it. */
export type PublicBranch = {
  id: string; shop: string; shopName: string; kind: 'supermarket' | 'minimarket'; name: string; address: string | null; town: string;
  at: Point | null; hours: string | null; confirmed: boolean; osm: boolean;
};
export type NearShop = PublicBranch & { /** straight line; null when the shop isn't on the map yet */ km: number | null };

/** Straight-line distance in kilometres. */
export function km([a, b]: Point, [c, d]: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((c - a) * rad) / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(((d - b) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The town someone is standing in, or null when they aren't in Malta or Gozo. */
export function nearestTown(p: Point): string | null {
  const [town, away] = Object.entries(CENTRES).map(([t, c]): [string, number] => [t, km(p, c)]).sort((a, b) => a[1] - b[1])[0];
  return away <= 6 ? town : null;
}

/**
 * The closest branch of each shop on the client's own island, nearest first.
 * A branch we have no map position for is ranked by its town's middle, and its
 * distance stays unknown.
 */
export function shopsNear(branches: PublicBranch[], town: string, from: Point | null): NearShop[] {
  const start = from ?? CENTRES[town];
  const island = islandOf(town);
  if (!start || !island) return [];
  const seen = new Set<string>();
  return branches.filter((b) => islandOf(b.town) === island)
    .map((b) => ({ b, rank: b.at ? km(start, b.at) : km(start, CENTRES[b.town]) + 0.5 }))
    .sort((x, y) => x.rank - y.rank)
    .filter(({ b }) => !seen.has(b.shop) && seen.add(b.shop))
    .map(({ b, rank }) => ({ ...b, km: b.at ? rank : null }));
}

export const awayText = (s: Pick<NearShop, 'km' | 'town'>) => (s.km === null ? `In ${s.town}` : s.km < 0.1 ? 'Under 100 m away' : s.km < 0.95 ? `About ${Math.round(s.km * 10) * 100} m away` : `About ${s.km < 10 ? Number(s.km.toFixed(1)) : Math.round(s.km)} km away`);

/** Opens the phone's maps app, or Google Maps. */
export const directionsUrl = (b: Pick<PublicBranch, 'at' | 'shopName' | 'address' | 'town'>) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(b.at ? b.at.join(',') : [b.shopName, b.address, b.town, 'Malta'].filter(Boolean).join(', '))}`;

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Opening times for a day (0 is Monday) from hours written the OpenStreetMap way. [] is closed, null is "we can't tell". */
export function opening(hours: string | null, day: number): [string, string][] | null {
  if (!hours) return null;
  if (hours.trim() === '24/7') return [['00:00', '24:00']];
  let found: [string, string][] | null = null;
  let last: number[] = [];
  for (const rule of hours.split(';').map((r) => r.trim()).filter(Boolean)) {
    const m = /^((?:(?:PH|Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?[, ]*)*)(.*)$/.exec(rule)!;
    const [names, times] = [m[1].trim(), m[2].trim()];
    // Public holidays have their own times: the page says those can differ.
    if (/^PH\s+\w/.test(names) || names === 'PH') continue;
    const more = !names;
    if (names) last = names.split(',').map((x) => x.trim()).filter((x) => x && x !== 'PH').flatMap((x) => {
      const [a, b] = x.split('-').map((d) => DAYS.indexOf(d));
      return b === undefined ? [a] : Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => (a + i) % 7);
    });
    if (!last.includes(day)) continue;
    if (/^(closed|off)$/.test(times)) { found = []; continue; }
    const spans = times.split(',').map((t) => /^(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/.exec(t.trim()));
    if (!spans.length || spans.some((s) => !s)) return null;
    const list = spans.map((s): [string, string] => [s![1].padStart(5, '0'), s![2].padStart(5, '0')]);
    found = more && found ? [...found, ...list] : list;
  }
  // Every day is written down except this one: they're closed.
  return found ?? (last.length ? [] : null);
}

/** "Open until 20:00", in Malta's time. Null when we don't know. */
export function openNow(hours: string | null, now = new Date()): { open: boolean; text: string } | null {
  const spans = opening(hours, weekday(maltaToday(now)));
  if (!spans) return null;
  if (spans[0]?.[1] === '24:00' && spans[0][0] === '00:00') return { open: true, text: 'Open 24 hours' };
  const at = mins(now.toLocaleTimeString('en-GB', { timeZone: 'Europe/Malta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  // Closing after midnight counts as open until then.
  const end = ([a, b]: [string, string]) => (mins(b) <= mins(a) ? 1440 : mins(b));
  const on = spans.find((s) => at >= mins(s[0]) && at < end(s));
  if (on) return { open: true, text: `Open until ${['00:00', '24:00'].includes(on[1]) ? 'midnight' : on[1]}` };
  const next = spans.find((s) => mins(s[0]) > at);
  return next ? { open: false, text: `Opens at ${next[0]}` } : { open: false, text: spans.length ? 'Closed now' : 'Closed today' };
}
