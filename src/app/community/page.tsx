import type { Metadata } from 'next';
import CommunityForm from '@/components/community/CommunityForm';

export const metadata: Metadata = {
  title: 'Vitality community check-in',
  description: 'A 2 minute check-in, your results, then join the Vitality community on WhatsApp.',
};

// Public form, sent as a plain link (Instagram bio, stories). Takes about 2 minutes.
export default function CommunityPage() {
  return <CommunityForm />;
}
