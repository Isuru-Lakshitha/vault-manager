// What's new in this build. Shown once after someone updates (web or Android).
// Keep `version` equal to package.json "version" (the Android versionName),
// and copy the same notes into public/app-version.json when the Play release is live.
export const RELEASE = {
  version: '1.1.0',
  notes: [
    'Fingerprint / face unlock for your app PIN (Settings → Security)',
    'Smoother scrolling, faster tab switching and quicker Quick Add on Android',
    'Easier sign-up: the verify-email screen now opens your vault by itself once you tap the link',
    'Sign-in fix: the keyboard no longer changes your username or password',
    'Cleaner, more consistent page layouts on phones',
  ],
};
