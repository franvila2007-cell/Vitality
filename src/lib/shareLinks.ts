// The forms / pages the coach sends to people, for /coach/links. Add one here
// and it shows up there.

// Public address the links are built from (so they're right even when the
// coach opens the app on a preview or localhost).
export const APP_URL = 'https://vitality-one-zeta.vercel.app';

export type ShareLink = { id: string; emoji: string; title: string; /** what it's used for, a few words */ use: string; url: string };

export const SHARE_LINKS: ShareLink[] = [
  { id: 'join', emoji: '👋', title: 'Start with Vitality', use: 'New leads', url: `${APP_URL}/join` },
  { id: 'sales', emoji: '🎯', title: '1-1 coaching sales page', use: 'Sales calls', url: 'https://vitality-coaching-page.vercel.app' },
  { id: 'assessment', emoji: '📋', title: 'Onboarding assessment', use: 'New 1-1 clients', url: `${APP_URL}/assessment` },
  { id: 'vitality-meal-plan', emoji: '🥗', title: 'Vitality meal plan', use: 'Vitality meal plans', url: `${APP_URL}/vitality-meal-plan` },
  { id: 'ibf-meal-plan', emoji: '🛡️', title: 'IronBodyFit meal plan', use: 'IronBodyFit members', url: `${APP_URL}/ironbodyfit-meal-plans` },
  { id: 'app', emoji: '📱', title: 'App login', use: 'Client sign-in', url: `${APP_URL}/login` },
];

// Business partners (B2B), for the "Vitality B2B" section of /coach/links, in small groups.
// Each plan has its 3 pack payment links, then its agreement.
export type ShareLinkGroup = { title: string; note?: string; links: ShareLink[] };
export const B2B_GROUPS: ShareLinkGroup[] = [
  {
    title: 'Pages',
    links: [
      { id: 'b2b', emoji: '🤝', title: 'Vitality goes B2B', use: 'Business partner calls', url: 'https://vitality-coaching-page.vercel.app/b2b' },
      { id: 'b2b-body-medics', emoji: '🏥', title: 'Body Medics page', use: 'Joseph\'s private page, shows prices', url: 'https://vitality-coaching-page.vercel.app/body-medics' },
      { id: 'b2b-body-medics-plan', emoji: '📱', title: 'Body Medics live app', use: 'Full Charge preview', url: 'https://vitality-coaching-page.vercel.app/body-medics-plan' },
    ],
  },
  {
    title: 'Coach-Led',
    note: 'The partner sets the numbers and meals, we build the PDF plan.',
    links: [
      { id: 'b2b-coach-led-25', emoji: '💳', title: 'Coach-Led, 25 plans, €500', use: '€20 each', url: 'https://buy.stripe.com/14A14m7UggfefvN5Ck8k80h' },
      { id: 'b2b-coach-led-50', emoji: '💳', title: 'Coach-Led, 50 plans, €900', use: '€18 each', url: 'https://buy.stripe.com/dRm28q4I40ggfvN3uc8k80i' },
      { id: 'b2b-coach-led-100', emoji: '💳', title: 'Coach-Led, 100 plans, €1,600', use: '€16 each', url: 'https://buy.stripe.com/5kQfZgdeA5AAdnF1m48k80j' },
      { id: 'b2b-coach-led-agreement', emoji: '📝', title: 'Coach-Led agreement (draft)', use: 'Fill in the blanks before sending', url: 'https://drive.google.com/file/d/1Tk4rQiJnupH3sqKFLZxb6kgIdA6hwfrJ/view' },
    ],
  },
  {
    title: 'Done For You',
    note: 'We set the numbers and build the PDF plan.',
    links: [
      { id: 'b2b-done-for-you-25', emoji: '💳', title: 'Done For You, 25 plans, €750', use: '€30 each', url: 'https://buy.stripe.com/aFa4gydeA8MM0ATd4M8k80k' },
      { id: 'b2b-done-for-you-50', emoji: '💳', title: 'Done For You, 50 plans, €1,400', use: '€28 each', url: 'https://buy.stripe.com/4gMbJ01vS4wwbfx5Ck8k80l' },
      { id: 'b2b-done-for-you-100', emoji: '💳', title: 'Done For You, 100 plans, €2,600', use: '€26 each', url: 'https://buy.stripe.com/28E14m1vS3sscjB1m48k80m' },
      { id: 'b2b-done-for-you-agreement', emoji: '📝', title: 'Done For You agreement (draft)', use: 'Fill in the blanks before sending', url: 'https://drive.google.com/file/d/15SRWVXhGHt0RzCjYe2hdBb3FJbPN89Ji/view' },
    ],
  },
  {
    title: 'Full Charge',
    note: 'The app on the client\'s phone, 12 weeks per client.',
    links: [
      { id: 'b2b-full-charge-25', emoji: '💳', title: 'Full Charge, 25 clients, €2,225', use: '€89 each', url: 'https://buy.stripe.com/3cI00ideA2ooabte8Q8k80n' },
      { id: 'b2b-full-charge-50', emoji: '💳', title: 'Full Charge, 50 clients, €3,950', use: '€79 each', url: 'https://buy.stripe.com/7sYfZgfmI6EEgzR3uc8k80o' },
      { id: 'b2b-full-charge-100', emoji: '💳', title: 'Full Charge, 100 clients, €6,900', use: '€69 each', url: 'https://buy.stripe.com/28E4gy8Ykd3297pfcU8k80p' },
      { id: 'b2b-full-charge-agreement', emoji: '📝', title: 'Full Charge agreement (draft)', use: 'Fill in the blanks before sending', url: 'https://drive.google.com/file/d/1g6bppt9ICAu4kENGGj9HYnxF3I9vBU1i/view' },
    ],
  },
  {
    title: 'Full branding',
    note: 'Optional add-on, paid once.',
    links: [
      { id: 'b2b-branding-pdf', emoji: '🎨', title: 'Full branding for PDF plans, €250', use: 'With Coach-Led or Done For You', url: 'https://buy.stripe.com/28E4gy2zW3ss2J11m48k80q' },
      { id: 'b2b-branding-full-charge', emoji: '🎨', title: 'Full branding for Full Charge, €400', use: 'With Full Charge only', url: 'https://buy.stripe.com/bJecN47Ug1kk5Vdc0I8k80r' },
    ],
  },
];

// Everything for the Vitality Reinvention Programme (was Project 2027, the 12-week group programme), for its own section on /coach/links.
export const P2027_LINKS: ShareLink[] = [
  { id: 'p2027-reinvention-agreement', emoji: '📄', title: 'Agreement', use: 'Sent to members to sign', url: 'https://drive.google.com/file/d/163LQcA0rNynFMaiowEbmKAb4WdbPxQou/view' },
  { id: 'p2027-pay-waitlist', emoji: '💰', title: 'Waiting list, €349', use: 'Paid upfront, until 5 January 23:59', url: 'https://buy.stripe.com/bJe9ASgqM1kk1EX1m48k80c' },
  { id: 'p2027-pay-upfront', emoji: '💰', title: 'Full price, €399', use: 'Paid upfront, until 10 January', url: 'https://buy.stripe.com/8x23cucaw9QQ4R9e8Q8k80d' },
  { id: 'p2027-pay-monthly', emoji: '💳', title: 'Monthly, €165', use: 'Send once a month, 3 times', url: 'https://buy.stripe.com/bJebJ04I4fbagzR2q88k80f' },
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
  { id: 'pay-12m-monthly', emoji: '💳', title: '12 months 1-1 coaching', use: 'monthly instalments', url: 'https://buy.stripe.com/7sYcN4a2oe764R9aWE8k80g' },
  { id: 'pay-12m-upfront', emoji: '💰', title: '12 months 1-1 coaching', use: 'paid upfront', url: 'https://buy.stripe.com/6oUdR82zWd322J1aWE8k804' },
  { id: 'pay-meal-plan', emoji: '🥗', title: 'Vitality meal plan', use: 'one-off', url: 'https://buy.stripe.com/8x28wOfmI0ggerJggY8k808' },
];
