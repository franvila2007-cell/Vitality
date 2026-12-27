import type { Metadata } from 'next';
import OnboardingForm from '@/components/project2027/OnboardingLoader';

export const metadata: Metadata = {
  title: 'Onboarding · Vitality Reinvention Programme',
  description: 'Welcome to the Vitality Reinvention Programme. Tell us where you are starting from.',
};

// Opened right after paying. Answers go to /api/project-2027/onboarding and are read back in the coach app.
export default function Project2027OnboardingPage() {
  return <OnboardingForm />;
}
