import type { NextConfig } from "next";

// The routes that make meal-plan PDFs need headless Chrome's packed browser
// files, which the build's file tracing doesn't pick up by itself.
const chromiumFiles = ['./node_modules/@sparticuz/chromium/bin/**/*'];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const nextConfig: NextConfig = {
  // Recipe photos on the clients' plan pages, resized for each screen.
  images: {
    remotePatterns: supabaseUrl ? [new URL('/storage/v1/object/public/meal-plan-photos/**', supabaseUrl)] : [],
    // A photo's address never changes, so keep each resized copy for a month (every new copy counts towards Vercel's limit).
    minimumCacheTTL: 60 * 60 * 24 * 31,
  },
  async headers() {
    return [{ source: '/plan/:token*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Referrer-Policy', value: 'no-referrer' }] }];
  },
  outputFileTracingIncludes: {
    '/api/coach/meal-plans/**': chromiumFiles,
    '/api/meal-plans/**': chromiumFiles,
  },
};

export default nextConfig;
