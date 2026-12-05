import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/pages/Privacy.jsx', import.meta.url), 'utf8');

test('privacy page explains the optional AI bill reading', () => {
  assert.ok(src.includes('Anthropic'), 'mentions Anthropic');
  assert.ok(src.includes('Improve with AI'), 'mentions Improve with AI');
  assert.ok(!src.includes('Receipt scanning runs on your device.'), 'old sentence is gone');
});
