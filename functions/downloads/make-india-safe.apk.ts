import { APK_BASE64 } from './apkBase64';

export function onRequestGet() {
  const binary = atob(APK_BASE64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="make-india-safe.apk"',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
