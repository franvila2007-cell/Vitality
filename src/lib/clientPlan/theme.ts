// Turns a gym's one brand colour into the page's button, text and background
// shades, for light and dark mode, keeping text readable on any colour.
type Rgb = [number, number, number];

const parse = (hex: string): Rgb => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Brand colour must look like #a1b2c3, got "${hex}"`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as Rgb;
};
const hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** `amount` of b mixed into a */
export const mix = (a: string, b: string, amount: number) => {
  const [x, y] = [parse(a), parse(b)];
  return hex(x.map((v, i) => v + (y[i] - v) * amount) as Rgb);
};
const luminance = (c: string) => {
  const [r, g, b] = parse(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const INK = '#14181a';
const WHITE = '#ffffff';
const AA = 4.5;

/** White or near-black, whichever reads better on this colour. */
export const textOn = (bg: string) => (contrast(bg, WHITE) >= AA || contrast(bg, WHITE) >= contrast(bg, INK) ? WHITE : INK);

/** Moves a colour towards `to` until it reads against every background. */
function readable(color: string, to: string, against: string[]): string {
  let c = color;
  for (let i = 0; i < 40 && against.some((bg) => contrast(c, bg) < AA); i++) c = mix(c, to, 0.08);
  return c;
}

/** CSS variables for a gym colour; plan.module.css falls back to Vitality's palette when they're absent. */
export function themeVars(color: string | null): Record<string, string> {
  if (!color) return {};
  // Buttons are a soft gradient between a and b: the text has to read on both ends.
  const on = textOn(color);
  const a = readable(color, on === WHITE ? '#000000' : WHITE, [on]);
  const b = mix(a, on === WHITE ? '#000000' : WHITE, 0.14);
  const darkBg = '#0f1213';
  const darkHero = mix('#15191b', color, 0.2);
  const lightHero = mix(WHITE, color, 0.13);
  return {
    '--l-a': b, '--l-b': a, '--l-on': on,
    '--l-ink': readable(color, '#000000', [WHITE, lightHero]),
    '--l-soft': mix('#f5f6f6', color, 0.04), '--l-track': mix('#e7eaea', color, 0.08), '--l-ring': mix('#c3c9ca', color, 0.25), '--l-line': '#e8ebeb',
    '--l-hero': `linear-gradient(165deg, #ffffff 0%, ${mix(WHITE, color, 0.05)} 45%, ${lightHero} 100%)`,
    '--l-text': INK, '--l-mut': '#545c5f',
    '--d-a': a, '--d-b': a, '--d-on': on,
    '--d-ink': readable(color, WHITE, [darkBg, darkHero]),
    '--d-bg': darkBg, '--d-card': '#191d1f', '--d-soft': '#1a1f21', '--d-track': '#343a3d', '--d-ring': '#5a6265', '--d-line': '#262c2e',
    '--d-hero': `linear-gradient(165deg, #121516 0%, ${mix('#121516', color, 0.1)} 55%, ${darkHero} 100%)`,
    '--d-text': '#f5f7f7', '--d-mut': '#b0b8ba',
    '--pop': a, '--on-pop': on, '--shade': '20 24 26',
    '--cook': `linear-gradient(155deg, #23292b 0%, #0e1112 100%)`,
  };
}
