import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryText } from '../src/utils/categoryEmoji.js';

test('categoryText drops a leading emoji so the icon is not shown twice', () => {
  assert.equal(categoryText('💰 Salary'), 'Salary');
  assert.equal(categoryText('🛍️ Shopping'), 'Shopping');
  assert.equal(categoryText('💰 💰 Salary'), 'Salary');
  assert.equal(categoryText('Food'), 'Food');
  assert.equal(categoryText('3 Wheeler'), '3 Wheeler');
  assert.equal(categoryText('#1 Priority'), '#1 Priority');
  assert.equal(categoryText('Food 🍔'), 'Food 🍔');
  assert.equal(categoryText(''), '');
  assert.equal(categoryText(undefined), '');
  assert.equal(categoryText('🍔'), '🍔'); // emoji-only name stays visible
});
