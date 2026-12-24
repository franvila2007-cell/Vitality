// Lets a client keep their plan on the home screen like an app: opening the
// icon goes straight to their own link. Says nothing about whether the link
// works, and nothing about them.
export async function GET(_req: Request, ctx: RouteContext<'/plan/[token]/manifest.webmanifest'>) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return new Response(null, { status: 404 });
  const start = `/plan/${token}`;
  return Response.json({
    id: start, name: 'Vitality meal plan', short_name: 'My plan', start_url: start, scope: start, display: 'standalone',
    background_color: '#ffffff', theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-store' } });
}
