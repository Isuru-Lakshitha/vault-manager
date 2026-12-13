import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const { hosting } = JSON.parse(read('../../firebase.json'));
// Firebase Hosting: when several header rules match a file, the later one wins.
const cacheFor = (source) => hosting.headers.findLastIndex(
  (rule) => rule.source === source && rule.headers.some((h) => h.key === 'Cache-Control'));

test('long-lived cache rules come after the catch-all, so they take effect', () => {
  const all = cacheFor('**');
  assert.ok(all >= 0);
  assert.ok(cacheFor('/assets/**') > all);
  assert.ok(cacheFor('/tesseract/**') > all);
});

test('a missing build file is not answered with index.html', () => {
  assert.equal(hosting.rewrites[0].source, '!/@(assets|tesseract)/**');
});

test('a new build does not delete the offline caches', () => {
  const main = read('../src/main.jsx');
  const block = main.slice(main.indexOf('const BUILD_STAMP'), main.indexOf('vite:preloadError'));
  assert.ok(block.includes('reg.update()'));
  assert.ok(!block.includes('caches.delete'));
});

test('chunk-error recovery deletes no caches and keeps the service worker', () => {
  for (const file of ['../index.html', '../src/utils/chunkRecovery.js', '../src/main.jsx', '../src/App.jsx', '../src/components/ErrorBoundary.jsx']) {
    assert.doesNotMatch(read(file), /caches\.delete|unregister\(\)/);
  }
});
