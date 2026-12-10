import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// recharts 3 puts .recharts-wrapper inside a 0-wide div, so a max-width or
// percent width on the wrapper squeezes every chart to 0px (blank charts).
test('no CSS rule limits .recharts-wrapper width', () => {
  const dir = fileURLToPath(new URL('../src/styles/', import.meta.url));
  const bad = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.css'))) {
    const css = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1].includes('.recharts-wrapper')) continue;
      if (/max-width\s*:|(^|[;\s])width\s*:\s*[\d.]+%/.test(m[2])) bad.push(`${f}: ${m[1].trim()}`);
    }
  }
  assert.deepEqual(bad, []);
});
