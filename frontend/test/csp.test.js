import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../../', import.meta.url);
const headers = JSON.parse(readFileSync(new URL('firebase.json', root), 'utf8')).hosting.headers.flatMap(h => h.headers);
const policy = headers.find(h => h.key === 'Content-Security-Policy-Report-Only')?.value || '';
const directive = name => policy.split(';').map(s => s.trim()).find(s => s.startsWith(name + ' ')) || '';

test('the report-only CSP allows every inline script in index.html by its hash', () => {
  const html = readFileSync(new URL('frontend/index.html', root), 'utf8');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(inline.length > 0);
  for (const body of inline) {
    const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
    assert.ok(directive('script-src').includes(hash), `index.html changed: add ${hash} to script-src in firebase.json`);
  }
});

test('the report-only CSP covers Firebase, App Check and the price APIs the app calls', () => {
  for (const name of ['default-src', 'script-src', 'connect-src', 'img-src', 'style-src', 'font-src']) assert.ok(directive(name), `${name} missing`);
  assert.doesNotMatch(directive('script-src'), /'unsafe-inline'|'unsafe-eval'/);
  for (const host of ['https://firestore.googleapis.com', 'https://firebasestorage.googleapis.com', 'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com', 'https://content-firebaseappcheck.googleapis.com', 'https://api.frankfurter.dev', 'https://api.coingecko.com'])
    assert.ok(directive('connect-src').includes(host), `${host} missing from connect-src`);
});
