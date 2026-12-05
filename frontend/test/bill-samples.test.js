import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../scripts/bill-accuracy.mjs';

// Rule: no field may be "sure" with a wrong value, and a field with an expected
// value must equal it or be blank/check. null expected = must be blank or check.
const { rows } = evaluate();
const names = [...new Set(rows.map((r) => r.name))];

test('the sample set has the expected bills', () => {
  assert.ok(names.length >= 15, `only ${names.length} bills found`);
});

for (const name of names) {
  test(`sample bill: ${name} has no wrong-while-sure field`, () => {
    const bad = rows.filter((r) => r.name === name && r.status === 'wrong-while-sure');
    assert.deepEqual(
      bad.map((r) => `${r.field}: got ${JSON.stringify(r.got)}, expected ${JSON.stringify(r.want)}`),
      [],
    );
  });
}
