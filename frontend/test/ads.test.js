import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adsAllowed, ADSENSE_CLIENT } from '../src/utils/ads.js';

const live = 'money-manager-isuru.web.app';

test('ads show on the live website', () => {
  assert.equal(adsAllowed({ native: false, hostname: live }), true);
});

test('ads never load in the Android app, even on the live address', () => {
  assert.equal(adsAllowed({ native: true, hostname: live }), false);
});

test('ads never load on localhost, previews or other hosts (tests, Lighthouse)', () => {
  for (const hostname of ['localhost', '127.0.0.1', 'money-manager-isuru.firebaseapp.com', 'money-manager-isuru--pr-1.web.app'])
    assert.equal(adsAllowed({ native: false, hostname }), false, hostname);
});

test('no ads while the address carries the user\'s own text (notes, searches, ids)', () => {
  assert.equal(adsAllowed({ native: false, hostname: live, search: '?q=Rent%20to%20landlord' }), false);
  assert.equal(adsAllowed({ native: false, hostname: live, search: '?highlight=abc123' }), false);
  assert.equal(adsAllowed({ native: false, hostname: live, hash: '#delete' }), false);
});

test('no ads without a publisher ID and an ad slot', () => {
  assert.equal(adsAllowed({ native: false, hostname: live, slot: '' }), false);
  assert.equal(adsAllowed({ native: false, hostname: live, client: '' }), false);
});

test('ads.txt names the same publisher', () => {
  const txt = readFileSync(new URL('../public/ads.txt', import.meta.url), 'utf8');
  assert.match(txt, new RegExp(`^google\\.com, ${ADSENSE_CLIENT.replace('ca-', '')}, DIRECT, f08c47fec0942fa0$`, 'm'));
});

test('index.html does not load AdSense (the Android app is built from it)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /googlesyndication|adsbygoogle/);
});
