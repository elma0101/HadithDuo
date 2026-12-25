import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The app id and name, in one place. `npx cap add` copies them into android/ and ios/ when
 * the native projects are created; to change them later, see docs/RELEASE.md.
 */
export const APP_ID = 'com.sirajalhadith.app';
export const APP_NAME = 'سراج الحديث';

/**
 * Local device testing only (`CAP_LOCAL_API_TEST=1 npm run build:mobile` with
 * VITE_API_BASE_URL=http://localhost:3080 and `adb reverse tcp:3080 tcp:3080`): lets the
 * https://localhost page call a plain-http API on the developer's machine. Never set for
 * store builds.
 */
const localApiTest = process.env.CAP_LOCAL_API_TEST === '1';

const config: CapacitorConfig = {
  appId: APP_ID,
  appName: APP_NAME,
  webDir: 'dist',
  // Page origins: https://localhost (Android), capacitor://localhost (iOS). Both are
  // allowed by the API's CORS (server/cors.ts).
  android: { allowMixedContent: localApiTest },
  ...(localApiTest ? { server: { cleartext: true } } : {}),
  backgroundColor: '#14172b',
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      // 0: hand over as soon as the WebView draws; index.html shows the splash picture.
      launchShowDuration: 0,
      backgroundColor: '#14172b',
      showSpinner: false,
    },
    SystemBars: {
      // Sets --safe-area-inset-* on the page (used by --safe-top… in src/index.css): env() is
      // wrong in Android WebViews before 140.
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
    StatusBar: {
      // Light text on the dark navy theme, drawn under the status bar (safe areas in CSS).
      style: 'DARK',
      backgroundColor: '#14172b',
      overlaysWebView: true,
    },
    LocalNotifications: {
      // White lantern drawn for 24 px by scripts/app-icons.py; gold accent.
      smallIcon: 'ic_stat_hadithduo',
      iconColor: '#f2b857',
      // iOS: show the reminder banner even if the app is open.
      presentationOptions: ['banner', 'sound', 'list'],
    },
  },
};

export default config;
