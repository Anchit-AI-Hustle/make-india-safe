import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLiveCctvFeeds, proxyCctvFrame } from '../src/cctv.ts';

afterEach(() => vi.unstubAllGlobals());

describe('CCTV frame proxy', () => {
  it('is India-only: no foreign feeds are ever returned', async () => {
    const result = await fetchLiveCctvFeeds();
    expect(result.feeds.every((f) => f.country === 'India')).toBe(true);
    expect(Object.keys(result.counts)).toEqual(['india-authorised']);
  });

  it('rejects non-India camera hosts', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const response = await proxyCctvFrame('https://images.data.gov.sg/frame.jpg');
    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects redirects and unsupported media types', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://example.test/frame.jpg' } }))
      .mockResolvedValueOnce(new Response('not an image', { headers: { 'content-type': 'text/html' } }));
    vi.stubGlobal('fetch', fetchMock);

    expect((await proxyCctvFrame('https://cctv.gov.in/frame.jpg')).status).toBe(403);
    expect((await proxyCctvFrame('https://cctv.gov.in/frame.jpg')).status).toBe(415);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
  });

  it('enforces the frame response size limit while streaming', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(5 * 1024 * 1024 + 1), { headers: { 'content-type': 'image/jpeg' } })));
    const response = await proxyCctvFrame('https://cctv.gov.in/frame.jpg');
    expect(response.status).toBe(413);
  });

  it('passes through only supported content and applies a timeout signal', async () => {
    let init: RequestInit | undefined;
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, options?: RequestInit) => {
      init = options;
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png; charset=binary' } });
    }));

    const response = await proxyCctvFrame('https://cctv.gov.in/frame.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});
