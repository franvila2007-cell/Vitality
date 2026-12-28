import { answerPicks, type Section } from '@/lib/assessment/questions';

// Project 2027 question schemas. The public forms render from these, the API
// routes re-validate against them, and the coach pages print answers from them.

const COUNT = ['0', '1', '2', '3', '4', '5', '6', '7'];

export const ONBOARDING_SECTIONS: Section[] = [
  {
    id: 'details',
    title: 'Your details',
    questions: [
      { id: 'first_name', type: 'text', label: 'First name', required: true, autoComplete: 'given-name', half: true },
      { id: 'last_name', type: 'text', label: 'Last name', required: true, autoComplete: 'family-name', half: true },
      { id: 'email', type: 'email', label: 'Email', required: true, autoComplete: 'email', hint: 'Use this same email for your weekly check-ins.' },
      { id: 'whatsapp', type: 'tel', label: 'WhatsApp number', required: true, autoComplete: 'tel', placeholder: '+356' },
      { id: 'age', type: 'number', label: 'Age', required: true, min: 14, max: 100, half: true },
      { id: 'gender', type: 'choice', label: 'Gender', required: true, options: ['Female', 'Male', 'Other'], half: true },
    ],
  },
  {
    id: 'body',
    title: 'Your starting point',
    intro: 'Your starting numbers are what we measure your 12 weeks against.',
    questions: [
      { id: 'height_cm', type: 'number', label: 'Height', required: true, unit: 'cm', min: 100, max: 250, half: true },
      { id: 'weight_kg', type: 'number', label: 'Current weight', required: true, unit: 'kg', min: 30, max: 350, step: 0.1, half: true },
      { id: 'waist_cm', type: 'number', label: 'Waist', hint: 'Around the belly button.', unit: 'cm', min: 40, max: 250, step: 0.5 },
    ],
  },
  {
    id: 'goal',
    title: 'Your goal',
    questions: [
      { id: 'main_goal', type: 'multi', label: 'What are your main goals?', hint: 'Select all that apply.', required: true, options: ['Fat loss', 'Muscle gain', 'Performance', 'Health and habits', 'Other'] },
      { id: 'main_goal_other', type: 'text', label: 'Tell us your goal', required: true, when: { id: 'main_goal', is: 'Other' } },
      { id: 'agreed_goal', type: 'textarea', label: 'The goal we agreed on our call', required: true, placeholder: 'e.g. Lose 8 kg and fit into my old jeans by April' },
      { id: 'why_it_matters', type: 'textarea', label: 'Why does this matter to you?', required: true },
    ],
  },
  {
    id: 'lifestyle',
    title: 'Your lifestyle',
    questions: [
      { id: 'job', type: 'text', label: 'What do you do for work?', required: true, autoComplete: 'organization-title' },
      { id: 'work_hours', type: 'text', label: 'Typical work hours', required: true, placeholder: 'e.g. Mon–Fri, 8:30–17:30' },
      { id: 'training_days', type: 'choice', label: 'How many days a week do you train right now?', required: true, options: COUNT },
      { id: 'training_type', type: 'text', label: 'What type of training?', placeholder: 'e.g. gym weights, running, padel, none' },
      { id: 'avg_steps', type: 'number', label: 'Average daily steps', hint: 'Check your phone’s health app. A rough number is fine.', unit: 'steps', min: 0, max: 60000 },
      { id: 'sleep_hours', type: 'number', label: 'How many hours do you sleep?', required: true, unit: 'hours', min: 2, max: 14, step: 0.5 },
      { id: 'stress', type: 'scale', label: 'How stressed are you right now?', required: true, scaleLabels: ['Very calm', 'Very stressed'] },
    ],
  },
  {
    id: 'food',
    title: 'Your food',
    questions: [
      { id: 'meals_per_day', type: 'choice', label: 'How many meals do you eat a day?', required: true, options: ['1', '2', '3', '4', '5', '6+'] },
      { id: 'foods_love', type: 'textarea', label: 'Foods you love', hint: 'We will build these into your plan.' },
      { id: 'foods_avoid', type: 'textarea', label: 'Foods you won’t eat', hint: 'Include any allergies or intolerances.' },
      {
        id: 'dietary_choices', type: 'multi', label: 'Dietary choices', required: true, hint: 'Select all that apply.',
        options: ['None', 'Vegetarian', 'Vegan', 'Pescatarian', 'Halal', 'Gluten-free', 'Dairy-free', 'Other'],
      },
      { id: 'cooking_ability', type: 'choice', label: 'How good are you in the kitchen?', required: true, options: ['Beginner', 'Comfortable', 'I love cooking'] },
      { id: 'eating_out_per_week', type: 'choice', label: 'How often do you eat out or order in, per week?', required: true, options: ['0', '1–2', '3–4', '5+'] },
      { id: 'alcohol_per_week', type: 'choice', label: 'Alcoholic drinks per week', required: true, options: ['None', '1–3', '4–7', '8–14', '15+'] },
    ],
  },
  {
    id: 'health',
    title: 'Your health',
    intro: 'Only your coach sees these answers. They help us look after you properly. Vitality coaching does not replace medical diagnosis or treatment.',
    questions: [
      { id: 'health_notes', type: 'textarea', label: 'Injuries or conditions we should know about', required: true, placeholder: 'Write "None" if there is nothing' },
      {
        id: 'restrictive_eating', type: 'choice', required: true,
        label: 'Have you ever had a history of restrictive or disordered eating?',
        hint: 'There is no judgement here. It just helps us coach you safely.',
        options: ['No', 'Yes', 'Prefer to discuss on a call'],
      },
      { id: 'appetite_medication', type: 'yesno', label: 'Do you take any medication that affects appetite or weight?', required: true },
    ],
  },
  {
    id: 'consent',
    title: 'Last step',
    questions: [
      { id: 'consent_terms', type: 'choice', label: 'I agree to the Vitality Reinvention Programme terms', required: true, options: ['I agree'] },
      { id: 'consent_health', type: 'choice', label: 'I consent to Vitality storing my health information to coach me', required: true, options: ['I consent'] },
    ],
  },
];

export const CHECKIN_SECTIONS: Section[] = [
  {
    id: 'numbers',
    title: 'Your numbers',
    questions: [
      { id: 'weight_kg', type: 'number', label: 'Weight', required: true, unit: 'kg', min: 30, max: 350, step: 0.1, hint: 'Same scale, in the morning, before food.', half: true },
      { id: 'waist_cm', type: 'number', label: 'Waist', unit: 'cm', min: 40, max: 250, step: 0.5, half: true },
      { id: 'avg_steps', type: 'number', label: 'Average daily steps', required: true, unit: 'steps', min: 0, max: 60000 },
      { id: 'sessions_completed', type: 'choice', label: 'Training sessions completed this week', required: true, options: COUNT },
      { id: 'days_food_logged', type: 'choice', label: 'Days you logged your food', required: true, options: COUNT },
    ],
  },
  {
    id: 'feelings',
    title: 'How you felt',
    questions: [
      { id: 'sleep_quality', type: 'scale', label: 'Sleep quality', required: true, scaleLabels: ['Terrible', 'Great'] },
      { id: 'energy', type: 'scale', label: 'Energy', required: true, scaleLabels: ['Flat', 'Buzzing'] },
      { id: 'hunger', type: 'scale', label: 'Hunger', required: true, scaleLabels: ['Not hungry', 'Starving'] },
      { id: 'stress', type: 'scale', label: 'Stress', required: true, scaleLabels: ['Very calm', 'Very stressed'] },
    ],
  },
  {
    id: 'week',
    title: 'Your week',
    questions: [
      { id: 'biggest_win', type: 'textarea', label: 'Biggest win this week', required: true },
      { id: 'biggest_struggle', type: 'textarea', label: 'Biggest struggle this week', required: true },
      { id: 'need_from_francesco', type: 'textarea', label: 'Anything you need from Francesco?' },
    ],
  },
];

/** Plain labels for the coach profile (onboarding answers, in order). */
export const RESTRICTIVE_LABEL: Record<string, string> = { yes: 'Yes', no: 'No', discuss: 'Prefers to discuss on a call' };

/** A member's goals for the coach, with their own words in place of "Other". */
export const goalLabel = (m: { main_goal: string; main_goal_other: string | null }) =>
  answerPicks(m.main_goal).map((g) => (g === 'Other' && m.main_goal_other ? m.main_goal_other : g)).join(', ');
