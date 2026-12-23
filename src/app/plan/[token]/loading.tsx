import Image from 'next/image';

// A white page with our mark, instead of the client app's loading screen.
export default function PlanLoading() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-white">
      <Image src="/vitality-logo.png" alt="Loading" width={389} height={309} unoptimized loading="eager" className="h-14 w-auto motion-safe:animate-pulse" />
    </div>
  );
}
