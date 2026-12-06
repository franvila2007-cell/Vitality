import type { NextConfig } from "next";

// The routes that make meal-plan PDFs need headless Chrome's packed browser
// files, which the build's file tracing doesn't pick up by itself.
const chromiumFiles = ['./node_modules/@sparticuz/chromium/bin/**/*'];

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/api/coach/meal-plans/**': chromiumFiles,
    '/api/meal-plans/**': chromiumFiles,
  },
};

export default nextConfig;
