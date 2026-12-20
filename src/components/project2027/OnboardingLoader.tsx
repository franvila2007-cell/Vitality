'use client';

import dynamic from 'next/dynamic';

// Restores saved progress from localStorage, which only exists in the browser.
const OnboardingForm = dynamic(() => import('./OnboardingForm'), {
  ssr: false,
  loading: () => <div className="min-h-screen w-full bg-[#fbfdfd]" />,
});

export default OnboardingForm;
