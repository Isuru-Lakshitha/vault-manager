// The inline script in index.html reloads the page when the app's own files
// can't load. It must not reload for ads, extensions or network errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function load() {
  const handlers = {};
  const location = { origin: 'https://app.test', pathname: '/transactions', href: '' };
  const store = new Map();
  const window = { location, addEventListener: (type, fn) => { handlers[type] = fn; } };
  vm.runInNewContext(script, {
    window, navigator: {}, Date,
    sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  });
  return { handlers, reloaded: () => location.href !== '' };
}

const fails = (type, event) => { const page = load(); page.handlers[type](event); return page.reloaded(); };
const scriptError = src => ({ target: { tagName: 'SCRIPT', src } });

test('reloads when one of the app\'s own scripts fails to load', () => {
  assert.equal(fails('error', scriptError('https://app.test/assets/index-abc.js')), true);
});

test('does not reload when another site\'s script is blocked', () => {
  assert.equal(fails('error', scriptError('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js')), false);
  assert.equal(fails('error', scriptError('chrome-extension://abc/assets/x.js')), false);
});

test('reloads when a lazy part of the app cannot be imported', () => {
  assert.equal(fails('unhandledrejection', { reason: new TypeError('Failed to fetch dynamically imported module: https://app.test/assets/Goals-abc.js') }), true);
});

test('does not reload for an ordinary failed network request', () => {
  assert.equal(fails('unhandledrejection', { reason: new TypeError('Failed to fetch') }), false);
});
