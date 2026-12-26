import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BARS_FOV, BAR_HEIGHT, BAR_SPACING, BARS_CAMERA_Y, BARS_TARGET_Y, BARS_MAX_TURN, barsCameraDistance } from '../src/three/barsView.js';

const cameraFor = (n, aspect) => {
  const camera = new THREE.PerspectiveCamera(BARS_FOV, aspect, 0.1, 100);
  camera.position.set(0, BARS_CAMERA_Y, barsCameraDistance(n, aspect));
  camera.lookAt(0, BARS_TARGET_Y, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
};

test('every corner of full-height bars and the month labels stay inside the picture', () => {
  for (const n of [1, 2, 3, 6, 12]) {
    for (const aspect of [1.2, 1.55, 2.2, 3.6]) {
      const camera = cameraFor(n, aspect);
      const half = ((n - 1) * BAR_SPACING) / 2;
      for (const turn of [-BARS_MAX_TURN, -0.18, -0.06]) {
        const axis = new THREE.Vector3(0, 1, 0);
        const check = (x, y, z, what) => {
          const p = new THREE.Vector3(x, y, z).applyAxisAngle(axis, turn).project(camera);
          assert.ok(Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1, `${what} n=${n} aspect=${aspect} turn=${turn}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);
        };
        for (const x of [-half - 0.56, half + 0.56]) for (const y of [0, BAR_HEIGHT]) for (const z of [-0.26, 0.26]) check(x, y, z, 'bar');
        for (const x of [-half, half]) check(x, -0.1, 1.55, 'label');
      }
    }
  }
});

test('four to six months on a wide screen keep the distance they always had', () => {
  assert.ok(Math.abs(barsCameraDistance(4, 3.4) - 7.4) < 1e-9);
  assert.ok(Math.abs(barsCameraDistance(6, 3.4) - 8.5) < 1e-9);
});
