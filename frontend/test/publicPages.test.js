import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const pub = new URL('../public/', import.meta.url);
const pages = readdirSync(pub, { recursive: true }).filter((f) => f.endsWith('index.html'));
const read = (f) => readFileSync(new URL(f, pub), 'utf8');
const APP_ROUTES = ['/', '/dashboard', '/privacy'];

test('every internal link on the public pages leads somewhere', () => {
  assert.ok(pages.length >= 9);
  for (const page of pages) {
    for (const [, href] of read(page).matchAll(/(?:href|src)="([/#][^"]*)"/g)) {
      const [path, id] = href.split('#');
      if (APP_ROUTES.includes(path)) continue;
      const file = path === '' ? page : path.endsWith('/') ? `${path.slice(1)}index.html` : path.slice(1);
      assert.ok(existsSync(new URL(file, pub)), `${page}: ${href}`);
      if (id) assert.ok(read(file).includes(`id="${id}"`), `${page}: ${href}`);
    }
  }
});

test('the sitemap lists every public page', () => {
  const map = read('sitemap.xml');
  for (const page of pages) assert.ok(map.includes(`web.app/${page.replace('index.html', '')}</loc>`), page);
  assert.match(read('robots.txt'), /^Sitemap: https:\/\/money-manager-isuru\.web\.app\/sitemap\.xml$/m);
});

test('links from the app to the public pages work', () => {
  const src = ['Landing.jsx', 'Privacy.jsx'].map((f) => readFileSync(new URL(`../src/pages/${f}`, import.meta.url), 'utf8')).join('');
  const links = [...src.matchAll(/href[=:] ?["'](\/(?:about|guide|articles|contact)\/[^"']*)["']/g)].map((m) => m[1].split('#'));
  assert.ok(links.length >= 9);
  for (const [path, id] of links) {
    assert.ok(existsSync(new URL(`${path.slice(1)}index.html`, pub)), path);
    if (id) assert.ok(read(`${path.slice(1)}index.html`).includes(`id="${id}"`), `${path}#${id}`);
  }
});

test('only the guide and the articles can show an ad', () => {
  for (const page of pages) {
    const expected = page === 'guide/index.html' || /^articles\/.+\/index\.html$/.test(page);
    for (const mark of ['/site/ads.js', 'data-ad ', 'data-consent']) assert.equal(read(page).includes(mark), expected, `${page}: ${mark}`);
  }
});

test('the service worker leaves the public pages alone', () => {
  const config = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  const deny = [...config.match(/navigateFallbackDenylist: \[(.*)\]/)[1].matchAll(/\/(\^(?:\\.|[^/])+)\//g)].map((m) => new RegExp(m[1]));
  const denied = (path) => deny.some((re) => re.test(path));
  for (const path of [...pages.map((p) => `/${p.replace('index.html', '')}`), '/guide', '/guide?x=1', '/site/site.css', '/sitemap.xml', '/robots.txt', '/ads.txt'])
    assert.ok(denied(path), `${path} would open the app`);
  for (const path of ['/', '/dashboard', '/privacy', '/accounts']) assert.ok(!denied(path), `${path} must open the app`);
  for (const top of new Set([...pages.map((p) => p.split('/')[0]), 'site']))
    assert.ok(config.includes(`'${top}/**'`), `${top} missing from globIgnores`);
});
