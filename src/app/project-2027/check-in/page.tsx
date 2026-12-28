import type { Metadata } from 'next';
import CheckinForm from '@/components/project2027/CheckinLoader';

export const metadata: Metadata = {
  title: 'Weekly check-in · Vitality Reinvention Programme',
  description: 'Your Sunday check-in for the Vitality Reinvention Programme.',
};

// One shared link for every member; the form recognises each person by email.
export default function Project2027CheckinPage() {
  return <CheckinForm />;
}
