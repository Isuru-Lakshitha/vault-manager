import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/pages/Privacy.jsx', import.meta.url), 'utf8');
// Only the "Outside Services" section, so a comment elsewhere can't satisfy the checks.
const start = src.indexOf("id: 'third-parties'");
const section = src.slice(start, src.indexOf('];', start));

test('privacy page explains the optional AI bill reading', () => {
  for (const phrase of [
    'Improve with AI', 'Anthropic', 'asia-south1', 'does not store the image',
    '20 a day', 'deleted automatically', 'nothing is sent unless you choose it',
  ]) assert.ok(section.includes(phrase), `mentions: ${phrase}`);
  assert.ok(!src.includes('Receipt scanning runs on your device.'), 'old sentence is gone');
});

test('privacy page does not overstate what Anthropic does', () => {
  for (const bad of [/never used for training/i, /zero retention/i, /not stored by Anthropic/i, /by default/i]) {
    assert.ok(!bad.test(section), `must not say ${bad}`);
  }
});

test('privacy page date was bumped for the website ads change', () => {
  assert.ok(src.includes('Last updated: December 9, 2026'));
});

test('privacy page explains the website-only ads honestly', () => {
  assert.ok(!/Zero Third-Party Selling or Ad Tracking/.test(src), 'old no-ads promise is gone');
  for (const phrase of ['Google AdSense', 'not the Android app', 'never send Google your accounts', 'adssettings.google.com', 'asks for your consent'])
    assert.ok(src.includes(phrase), `mentions: ${phrase}`);
  assert.ok(section.includes('Google AdSense'), 'outside-services section names AdSense');
});
