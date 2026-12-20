import type { Metadata } from 'next';

// Public Project 2027 pages: private links, kept out of search results.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function Project2027Layout({ children }: { children: React.ReactNode }) {
  return children;
}
