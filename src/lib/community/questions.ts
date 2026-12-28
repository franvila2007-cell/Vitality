import type { Answers, Section } from '@/lib/assessment/questions';

// The free community check-up (/community): about 2 minutes. Six areas scored 1-10
// (10 = great), a goal, the biggest struggle and an optional note. The scores become the
// "where to improve" meter on the thank-you screen and the overview in the coach app.

// The community WhatsApp group (the link without Instagram/Facebook tracking bits).
export const WHATSAPP_URL = 'https://chat.whatsapp.com/FwthwK0uIIZ4nlniP4CL5q';

export const AREAS = [
  { id: 'nutrition', label: 'Nutrition', question: 'How happy are you with the way you eat?', low: 'Not at all', high: 'Very happy',
    tip: 'Start with one habit: build each meal around protein and a handful of veg. Do not change everything at once.' },
  { id: 'training', label: 'Training and movement', question: 'How happy are you with how much you move and train?', low: 'Not at all', high: 'Very happy',
    tip: 'Pick a minimum you can always hit, like 3 sessions of 30 minutes a week, plus a daily walk.' },
  { id: 'sleep', label: 'Sleep', question: 'How well do you sleep?', low: 'Badly', high: 'Really well',
    tip: 'Wake up at the same time every day, no caffeine after 2pm, and screens down 30 minutes before bed.' },
  { id: 'stress', label: 'Stress', question: 'How well do you handle stress?', low: 'Not well', high: 'Very well',
    tip: 'Take 10 minutes a day that are only yours: a walk without your phone, breathing, or stretching.' },
  { id: 'energy', label: 'Energy', question: 'How are your energy levels on most days?', low: 'Drained', high: 'Full of energy',
    tip: 'Check the basics first: protein at breakfast, water through the day, daily sunlight and steps.' },
  { id: 'consistency', label: 'Consistency', question: 'How consistent are you with healthy habits?', low: 'Hardly ever', high: 'Every day',
    tip: 'Make the habit smaller. Shrink it until it is too easy to skip, then build up from there.' },
] as const;
export type AreaId = (typeof AREAS)[number]['id'];

export const GOALS = ['Lose fat', 'Build muscle', 'Improve performance', 'Eat healthier', 'More energy', 'Feel better day to day'];
export const STRUGGLES = [
  'Knowing what to eat', 'Staying consistent', 'Motivation', 'Not enough time', 'Cravings and snacking', 'Not seeing results', 'Not sure where to start',
];

export const COMMUNITY_SECTION: Section = {
  id: 'community',
  title: 'Community check-up',
  questions: [
    { id: 'first_name', type: 'text', label: 'First name', required: true, autoComplete: 'given-name', half: true },
    { id: 'last_name', type: 'text', label: 'Surname', required: true, autoComplete: 'family-name', half: true },
    { id: 'email', type: 'email', label: 'Email', required: true, autoComplete: 'email' },
    ...AREAS.map((a) => ({ id: a.id, type: 'scale' as const, label: a.question, required: true, scaleLabels: [a.low, a.high] as [string, string] })),
    { id: 'goal', type: 'multi', label: 'What are your main goals right now?', hint: 'Select all that apply.', required: true, options: GOALS },
    { id: 'struggle', type: 'choice', label: 'What do you struggle with most?', required: true, options: STRUGGLES },
    { id: 'message', type: 'textarea', label: 'What would help you most right now?', placeholder: 'Optional. A question, or a topic you would like us to cover.' },
  ],
};

export type Scores = Record<AreaId, number>;

export function scoresFrom(clean: Answers): Scores {
  return Object.fromEntries(AREAS.map((a) => [a.id, Number(clean[a.id]) || 0])) as Scores;
}

/** Areas sorted weakest first. */
export function weakest(scores: Partial<Record<string, number>>) {
  return AREAS.map((a) => ({ ...a, score: Number(scores[a.id]) || 0 })).sort((x, y) => x.score - y.score);
}

export const average = (scores: Partial<Record<string, number>>) => {
  const v = AREAS.map((a) => Number(scores[a.id]) || 0);
  return v.reduce((s, n) => s + n, 0) / v.length;
};

/** Bar colour for a 1-10 score. */
export const scoreColour = (n: number) => (n >= 8 ? '#12a39a' : n >= 5 ? '#f0a43a' : '#e0584f');
