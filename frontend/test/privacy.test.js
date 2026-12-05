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

test('privacy page date was bumped for the AI change', () => {
  assert.ok(src.includes('Last updated: December 5, 2026'));
});
