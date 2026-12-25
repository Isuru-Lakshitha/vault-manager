import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allow3d } from '../src/three/allow3d.js';

const good = { wide: true, connection: { effectiveType: '4g' }, deviceMemory: 8, cores: 8 };

test('a capable wide screen gets live 3D', () => assert.equal(allow3d(good), true));

test('browsers that hide memory, cores and connection still get 3D', () => {
  assert.equal(allow3d({ wide: true }), true);
});

for (const [name, change] of Object.entries({
  'phone-sized screen': { wide: false },
  'reduced motion': { reducedMotion: true },
  'Android app': { native: true },
  'Data Saver': { connection: { saveData: true } },
  'slow connection': { connection: { effectiveType: '3g' } },
  'little memory': { deviceMemory: 2 },
  'few cores': { cores: 2 },
})) test(`${name} gets the picture`, () => assert.equal(allow3d({ ...good, ...change }), false));
