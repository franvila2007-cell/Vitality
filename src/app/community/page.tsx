import type { Metadata } from 'next';
import CommunityForm from '@/components/community/CommunityForm';

export const metadata: Metadata = {
  title: 'Vitality check-up',
  description: 'A 2 minute check-up on your health and habits. See where you are strongest and where to improve.',
};

// Public check-up form, sent as a plain link (Instagram bio, stories). Takes about 2 minutes.
export default function CommunityPage() {
  return <CommunityForm />;
}
