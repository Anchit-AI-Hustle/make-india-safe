export const onRequest = async (context: { request: Request }) => {
  const url = new URL(context.request.url);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  if (url.pathname === '/api/v1/session') {
    return new Response(JSON.stringify({ signedIn: false }), { status: 200, headers });
  }
  if (url.pathname === '/api/v1/public') {
    return new Response(
      JSON.stringify({
        welcome: "Official safety notices and India-first God's Eye public corridor grid.",
        show: { advisories: false, map: false, stats: false, reports: false },
        advisories: [],
        stats: null,
        categories: [],
        areas: [],
        needsSetup: true,
      }),
      { status: 200, headers },
    );
  }
  return new Response(
    JSON.stringify({
      error: 'Control room storage is not attached yet. Free 1 Durable Object namespace or upgrade to Workers Paid to enable staff sign-in.',
    }),
    { status: 503, headers },
  );
};
