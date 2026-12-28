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
  { id: 'app', emoji: '📱', title: 'App login', use: 'Client sign-in', url: `${APP_URL}/login` },
];

// Everything for the Vitality Reinvention Programme (was Project 2027, the 12-week group programme), for its own section on /coach/links.
export const P2027_LINKS: ShareLink[] = [
  { id: 'p2027-reinvention-agreement', emoji: '📄', title: 'Agreement', use: 'Sent to members to sign', url: 'https://drive.google.com/file/d/163LQcA0rNynFMaiowEbmKAb4WdbPxQou/view' },
  { id: 'p2027-pay-waitlist', emoji: '⏳', title: 'Payment: waiting list price', use: 'Waiting list only, paid in full', url: 'https://buy.stripe.com/bJe9ASgqM1kk1EX1m48k80c' },
  { id: 'p2027-pay-full', emoji: '💰', title: 'Payment: full price', use: 'Everyone else, paid in full', url: 'https://buy.stripe.com/8x23cucaw9QQ4R9e8Q8k80d' },
  { id: 'p2027-pay-instalments', emoji: '💳', title: 'Payment: instalments', use: '3 monthly payments', url: 'https://buy.stripe.com/aFa00icaw9QQbfx0i08k80e' },
  { id: 'p2027-onboarding', emoji: '🚀', title: 'Onboarding form', use: 'Members, right after paying', url: `${APP_URL}/reinvention/onboarding` },
  { id: 'p2027-checkin', emoji: '✅', title: 'Weekly check-in', use: 'Members, every Sunday', url: `${APP_URL}/reinvention/check-in` },
  { id: 'p2027-terms', emoji: '🛡️', title: 'Terms', use: 'Anyone who asks', url: `${APP_URL}/reinvention/terms` },
  { id: 'p2027-drive', emoji: '📁', title: 'Drive folder', use: 'Programme files for members', url: 'https://drive.google.com/drive/folders/1YFyyD7ZW5abZsB7YW2h7_HToPclLW1lU' },
];

// The free Vitality community: the check-up form (how people are doing) and the WhatsApp group (open to everyone).
export const COMMUNITY_LINKS: ShareLink[] = [
  { id: 'community-checkin', emoji: '🌱', title: 'Community check-up', use: 'How people are doing, free community', url: `${APP_URL}/community` },
  { id: 'community-whatsapp', emoji: '💬', title: 'WhatsApp community', use: 'Open to everyone, join anytime', url: 'https://chat.whatsapp.com/FwthwK0uIIZ4nlniP4CL5q' },
];

// The agreements a normal 1-1 coaching client signs, one per package length.
export const AGREEMENT_LINKS: ShareLink[] = [
  { id: 'agreement-3m', emoji: '📝', title: '3 months 1-1 coaching', use: 'agreement', url: 'https://drive.google.com/file/d/1KvwMpQ8Ty8FXoyA3EtQWLKd9tuA5z5OR/view' },
  { id: 'agreement-6m', emoji: '📝', title: '6 months 1-1 coaching', use: 'agreement', url: 'https://drive.google.com/file/d/1PxajKA7FRJP5qsh37wjp5skQi6RiFJUI/view' },
  { id: 'agreement-12m', emoji: '📝', title: '12 months 1-1 coaching', use: 'agreement', url: 'https://drive.google.com/file/d/1wXEKms4os6ZN1cn3sdBwvNOAF-2kH79b/view' },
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
