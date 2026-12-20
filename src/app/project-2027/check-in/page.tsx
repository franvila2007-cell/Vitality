import type { Metadata } from 'next';
import CheckinForm from '@/components/project2027/CheckinLoader';

export const metadata: Metadata = {
  title: 'Weekly check-in · Vitality Project 2027',
  description: 'Your Sunday Project 2027 check-in.',
};

// One shared link for every member; the form recognises each person by email.
export default function Project2027CheckinPage() {
  return <CheckinForm />;
}
