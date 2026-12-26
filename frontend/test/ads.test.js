import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const script = read('../public/site/ads.js');
const live = 'money-manager-isuru.web.app';

// Runs the real ad script against a tiny fake page and reports whether it asked Google for an ad.
function run({ hostname = live, referrer = '', native = false, history = [] } = {}) {
  const added = [];
  const box = { hidden: true, appendChild() {} };
  const el = () => ({ setAttribute() {}, addEventListener() {} });
  const consent = { hidden: true, addEventListener: (_, fn) => { consent.click = fn; } };
  const window = { location: { hostname, origin: `https://${hostname}` } };
  window.navigation = { entries: () => history.map((url) => ({ url })) };
  if (native) window.Capacitor = { isNativePlatform: () => true };
  const document = {
    referrer, createElement: el, head: { appendChild: (s) => added.push(s.src) },
    querySelector: (q) => (q === '[data-ad]' ? box : consent),
  };
  vm.runInNewContext(script, { window, document });
  assert.equal(box.hidden, added.length === 0, 'the ad box shows only with an ad');
  // Ad choices: always offered on the live site; without an ad they open in a clean new tab.
  assert.equal(consent.hidden, native || hostname !== live);
  if (!consent.hidden && !added.length) {
    let opened; window.open = (...args) => { opened = args; }; window.location.pathname = '/guide/';
    consent.click();
    assert.deepEqual(opened, ['/guide/#cookies', '_blank', 'noopener,noreferrer']);
  }
  return added.length === 1 && added[0].startsWith('https://pagead2.googlesyndication.com/');
}

test('ads show on the live website', () => {
  assert.equal(run(), true);
  assert.equal(run({ referrer: 'https://www.google.com/search?q=budget' }), true);
  assert.equal(run({ referrer: `https://${live}/articles/` }), true);
});

test('ads never load in the Android app, even on the live address', () => {
  assert.equal(run({ native: true }), false);
});

test('ads never load on localhost, previews or other hosts', () => {
  for (const hostname of ['localhost', '127.0.0.1', 'money-manager-isuru.firebaseapp.com', 'money-manager-isuru--pr-1.web.app'])
    assert.equal(run({ hostname }), false, hostname);
});

test('no ad when the visitor came from an app address with their own text in it', () => {
  assert.equal(run({ referrer: `https://${live}/transactions?q=Rent%20to%20landlord` }), false);
});

test('no ad when this tab visited such an address earlier', () => {
  const at = (path) => `https://${live}${path}`;
  assert.equal(run({ referrer: at('/privacy'), history: [at('/transactions?q=Rent'), at('/privacy'), at('/guide/')] }), false);
  assert.equal(run({ referrer: at('/privacy'), history: [at('/privacy'), at('/guide/')] }), true);
});

test('ads.txt names the same publisher', () => {
  const pub = script.match(/ca-(pub-\d+)/)[1];
  assert.match(read('../public/ads.txt'), new RegExp(`^google\\.com, ${pub}, DIRECT, f08c47fec0942fa0$`, 'm'));
});

test('the app itself has no ad code (private screens, and the Android app)', () => {
  assert.doesNotMatch(read('../index.html'), /googlesyndication|adsbygoogle|site\/ads\.js/);
  const src = new URL('../src/', import.meta.url);
  for (const file of readdirSync(src, { recursive: true }).filter((f) => /\.(jsx?|css)$/.test(f)))
    assert.doesNotMatch(readFileSync(new URL(file, src), 'utf8'), /googlesyndication|adsbygoogle/, file);
});
