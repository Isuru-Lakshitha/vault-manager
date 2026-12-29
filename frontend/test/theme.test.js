import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const calls = [];
let native = true;
let phoneLight = false;
let onPhoneChange = null;
let savedTheme = null;
globalThis.localStorage = { getItem: () => savedTheme, setItem() {} };
globalThis.document = {
  body: { classList: { toggle() {} } },
  documentElement: { style: {} },
  querySelectorAll: () => [],
};
let browser = 'Chrome/150.0.0.0';
Object.defineProperty(globalThis, 'navigator', { value: { get userAgent() { return browser; } } });
globalThis.window = {
  matchMedia: () => ({
    get matches() { return phoneLight; },
    addEventListener: (_, fn) => { onPhoneChange = fn; },
    removeEventListener: () => { onPhoneChange = null; },
  }),
  Capacitor: {
    isNativePlatform: () => native,
    Plugins: { SystemBars: { setStyle: async (o) => { calls.push(o.style); } } },
  },
};
const { applyTheme, setDarkScreen } = await import('../src/utils/theme.js');

test('Android: the status bar clock follows the app theme, not the phone', () => {
  calls.length = 0;
  phoneLight = true;
  applyTheme();        // no saved choice: the app is dark even on a light phone
  applyTheme('light');
  applyTheme('system');
  phoneLight = false;
  onPhoneChange();     // the phone switches to dark while "system" is chosen
  assert.deepEqual(calls, ['DARK', 'LIGHT', 'LIGHT', 'DARK']);
});

test('Android: the clock stays light on the PIN lock, which is dark in both themes', () => {
  calls.length = 0;
  savedTheme = 'light';
  setDarkScreen(true);
  applyTheme();         // e.g. synced settings arrive while locked
  setDarkScreen(false); // unlocked: back to the light theme's dark clock
  savedTheme = null;
  assert.deepEqual(calls, ['DARK', 'DARK', 'LIGHT']);
});

test('Android: an old WebView keeps a dark strip behind the clock, so it stays light', () => {
  calls.length = 0;
  browser = 'Chrome/139.0.0.0';
  applyTheme('light');
  browser = 'Chrome/150.0.0.0';
  assert.deepEqual(calls, ['DARK']);
});

test('Android: the clock is already light while the dark start screen shows', () => {
  const config = JSON.parse(readFileSync(new URL('../capacitor.config.json', import.meta.url), 'utf8'));
  assert.equal(config.plugins.SystemBars.style, 'DARK');
});

test('the website never touches the system bars', () => {
  calls.length = 0;
  native = false;
  applyTheme('light');
  native = true;
  assert.deepEqual(calls, []);
});
