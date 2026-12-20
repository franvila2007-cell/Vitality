'use client';

import dynamic from 'next/dynamic';

// Remembers the member's email on this device, which only exists in the browser.
const CheckinForm = dynamic(() => import('./CheckinForm'), {
  ssr: false,
  loading: () => <div className="min-h-screen w-full bg-[#fbfdfd]" />,
});

export default CheckinForm;
