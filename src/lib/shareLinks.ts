// The forms / pages the coach sends to people, for /coach/links. Add one here
// and it shows up there.

// Public address the links are built from (so they're right even when the
// coach opens the app on a preview or localhost).
export const APP_URL = 'https://vitality-one-zeta.vercel.app';

export type ShareLink = { id: string; emoji: string; title: string; /** what it's used for, a few words */ use: string; url: string };

export const SHARE_LINKS: ShareLink[] = [
  { id: 'join', emoji: '👋', title: 'Start with Vitality', use: 'New leads', url: `${APP_URL}/join` },
  { id: 'sales', emoji: '🎯', title: '1-1 coaching sales page', use: 'Sales calls', url: 'https://vitality-coaching-page.vercel.app' },
  { id: 'b2b', emoji: '🤝', title: 'Vitality goes B2B', use: 'Business partner calls', url: 'https://vitality-coaching-page.vercel.app/b2b' },
  { id: 'assessment', emoji: '📋', title: 'Onboarding assessment', use: 'New 1-1 clients', url: `${APP_URL}/assessment` },
  { id: 'vitality-meal-plan', emoji: '🥗', title: 'Vitality meal plan', use: 'Vitality meal plans', url: `${APP_URL}/vitality-meal-plan` },
  { id: 'ibf-meal-plan', emoji: '🛡️', title: 'IronBodyFit meal plan', use: 'IronBodyFit members', url: `${APP_URL}/ironbodyfit-meal-plans` },
  { id: 'p2027-onboarding', emoji: '🚀', title: 'Project 2027 onboarding', use: 'Project 2027 members, after paying', url: `${APP_URL}/project-2027/onboarding` },
  { id: 'p2027-checkin', emoji: '✅', title: 'Project 2027 weekly check-in', use: 'Project 2027 members, every Sunday', url: `${APP_URL}/project-2027/check-in` },
  { id: 'app', emoji: '📱', title: 'App login', use: 'Client sign-in', url: `${APP_URL}/login` },
];

// Stripe payment links, for the "Payment links" section of /coach/links. Each is the checkout
// page a client pays on: coaching either in monthly instalments or all upfront.
export const PAYMENT_LINKS: ShareLink[] = [
  { id: 'pay-3m-monthly', emoji: '💳', title: '3 months 1-1 coaching', use: 'monthly instalments', url: 'https://buy.stripe.com/3cIdR8b6sgfe6Zhc0I8k80a' },
  { id: 'pay-3m-upfront', emoji: '💰', title: '3 months 1-1 coaching', use: 'paid upfront', url: 'https://buy.stripe.com/3cI28q7Ug7II97p1m48k80b' },
  { id: 'pay-6m-monthly', emoji: '💳', title: '6 months 1-1 coaching', use: 'monthly instalments', url: 'https://buy.stripe.com/fZuaEWcawbYYerJ5Ck8k809' },
  { id: 'pay-6m-upfront', emoji: '💰', title: '6 months 1-1 coaching', use: 'paid upfront', url: 'https://buy.stripe.com/3cI7sK0rO9QQ0ATaWE8k802' },
  { id: 'pay-12m-monthly', emoji: '💳', title: '12 months 1-1 coaching', use: 'monthly instalments', url: 'https://buy.stripe.com/28EbJ0eiE6EE4R99SA8k805' },
  { id: 'pay-12m-upfront', emoji: '💰', title: '12 months 1-1 coaching', use: 'paid upfront', url: 'https://buy.stripe.com/6oUdR82zWd322J1aWE8k804' },
  { id: 'pay-meal-plan', emoji: '🥗', title: 'Vitality meal plan', use: 'one-off', url: 'https://buy.stripe.com/8x28wOfmI0ggerJggY8k808' },
];
