# Make India Safe Android shell

A small native Android app (WebView shell, like The Third Eye and Car Buddy
APKs) that opens the live Make India Safe platform full screen with its own
icon, and grants the site camera, microphone and location permission prompts.

The signed APK is served at /downloads/make-india-safe.apk from
functions/downloads/, where it is stored base64 in apkBase64.ts so it can live
in git. Rebuild with aapt2, javac, d8, zipalign and apksigner from the Android
SDK build-tools, sign with the same keystore as the previous build (updates
must keep the same signing key), then regenerate apkBase64.ts.

The Expo app in mobile/ remains the fuller native app for store releases.
