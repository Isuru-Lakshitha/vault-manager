// What's new in this build. Shown once after someone updates (web or Android).
// Keep `version` equal to package.json "version" (the Android versionName),
// and copy the same notes into public/app-version.json when the Play release is live.
export const RELEASE = {
  version: '1.1.1',
  notes: [
    'Opens about twice as fast, with no verify-email flash on start',
    'Notifications (the bell) now open properly on phones',
    'Fingerprint / face unlock for your app PIN (Settings → Security)',
    'Smoother scrolling and faster tab switching on Android',
    'Easier sign-up and a sign-in fix for phone keyboards',
  ],
};
