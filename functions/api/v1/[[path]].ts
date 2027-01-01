import { fetchLiveCctvFeeds, proxyCctvFrame } from '../../../apps/worker/src/cctv.ts';

export const onRequest = async (context: { request: Request }) => {
  const url = new URL(context.request.url);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  if (url.pathname === '/api/v1/cctv/live') {
    const data = await fetchLiveCctvFeeds();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...headers, 'cache-control': 'public, max-age=15' },
    });
  }
  if (url.pathname === '/api/v1/cctv/frame') {
    return proxyCctvFrame(url.searchParams.get('url'));
  }
  if (url.pathname === '/api/v1/session') {
    return new Response(JSON.stringify({ signedIn: false }), { status: 200, headers });
  }
  if (url.pathname === '/api/v1/public') {
    return new Response(
      JSON.stringify({
        connected: false,
        welcome: 'Emergency numbers, safety guides and maps. The control room is not connected yet.',
        show: { advisories: false, map: false, stats: false, reports: false },
        advisories: [],
        stats: null,
        categories: [],
        areas: [],
        needsSetup: false,
      }),
      { status: 200, headers },
    );
  }
  if (url.pathname === '/api/v1/public/ops') {
    return new Response(
      JSON.stringify({ openVerified: 0, pendingReview: 0, challans: 0, efirs: 0, openIncidents: 0, verifiedCases: 0, challansIssued: 0, firDigests: 0 }),
      { status: 200, headers },
    );
  }
  if (url.pathname === '/api/v1/public/spoc-feed') {
    return new Response(JSON.stringify({ region: 'IN', cases: [] }), { status: 200, headers });
  }
  return new Response(
    JSON.stringify({
      error: 'The control room is not connected yet, so nothing was saved. In an emergency, call 112.',
    }),
    { status: 503, headers },
  );
};
