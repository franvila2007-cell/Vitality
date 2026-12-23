// Who a meal plan is made for. One entry per source of requests.
// Safe to import anywhere (no server code).
export type PlanBrand = {
  key: string;
  /** Spelled exactly as the partner writes it in plans */
  name: string;
  /**
   * true: the client gets the private spin-the-plate page and no PDF.
   * false: the plan goes out as a PDF, as gym plans do. The page is Vitality's
   * own (its look, its name), so it stays off for partner gyms.
   */
  clientPage: boolean;
};

export const PLAN_BRANDS = {
  vitality: { key: 'vitality', name: 'Vitality', clientPage: true },
  ironbodyfit: { key: 'ironbodyfit', name: 'Iron BodyFit', clientPage: false },
} as const satisfies Record<string, PlanBrand>;

/** Whether this request's client gets the private page. An unknown source never does. */
export const hasClientPage = (source: string | null | undefined): boolean =>
  (PLAN_BRANDS as Record<string, PlanBrand>)[source ?? '']?.clientPage ?? false;
