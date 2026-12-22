// Who a meal plan is branded for. One entry per partner: adding a gym (e.g.
// Body Medics) means one new entry here and its logo in /public.
// Safe to import anywhere (no server code).
export type PlanBrand = {
  key: string;
  /** Spelled exactly as the partner writes it in plans */
  name: string;
  logo: { src: string; width: number; height: number };
  /** Main colour. Button text and dark-mode shades are worked out from it (clientPlan/theme.ts). null = Vitality's own palette. */
  color: string | null;
  /** Partner gym: never show Vitality's coaching offers, prices or WhatsApp community (we promised partners we don't pitch their members). */
  partner: boolean;
};

export const PLAN_BRANDS = {
  vitality: { key: 'vitality', name: 'Vitality', logo: { src: '/vitality-logo.png', width: 389, height: 309 }, color: null, partner: false },
  ironbodyfit: { key: 'ironbodyfit', name: 'Iron BodyFit', logo: { src: '/ironbodyfit-logo.png', width: 283, height: 256 }, color: '#e3173e', partner: true },
} as const satisfies Record<string, PlanBrand>;

/**
 * The brand for a request's source. An unknown source must never fall back to
 * Vitality's own pages (that could pitch a gym's member), so it throws.
 */
export function planBrand(source: string): PlanBrand {
  const brand = (PLAN_BRANDS as Record<string, PlanBrand>)[source];
  if (!brand) throw new Error(`No plan brand set up for "${source}"`);
  return brand;
}
