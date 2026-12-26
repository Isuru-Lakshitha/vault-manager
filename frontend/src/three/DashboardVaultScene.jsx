import { useEffect, useRef } from 'react';
import { useThreeScene, lightAndRender } from './useThreeScene';
import { createVault, lightVault, placeCamera, DOOR_OPEN } from './vaultModel';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeInOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const easeOut = (x) => 1 - (1 - x) ** 3;

/*
 * Live version of the Dashboard vault. The wheel turns, the door swings open
 * and the coins drop in; then it stops drawing until the pointer moves.
 * `opened()` says whether the opening has already been seen (then it starts
 * open); `onOpened` is called when it plays. Decorative only.
 */
export default function DashboardVaultScene({ counts, opened, onOpened, onStatus }) {
  const calls = useRef({});
  useEffect(() => { calls.current = { onOpened, onStatus }; });
  const { canvasRef, status } = useThreeScene((ctx) => {
    const { THREE, scene, camera, colors, pointer } = ctx;
    placeCamera(camera);
    lightAndRender(ctx);
    lightVault(THREE, scene, colors.light);
    const { root, door, wheel, addCoin } = createVault(THREE, colors);
    scene.add(root);
    const both = counts.a > 0 && counts.d > 0;
    const coins = [[-1, counts.a], [1, counts.d]].flatMap(([side, n]) => Array.from({ length: n }, (_, i) => {
      const coin = addCoin(side, i, both);
      return { coin, restY: coin.position.y, delay: 1.25 + i * 0.06 + (side > 0 ? 0.1 : 0) };
    }));
    let skip = null; // decided on the first frame: the picture may open while shaders compile
    const end = Math.max(1.9, ...coins.map((c) => c.delay + 0.45));

    const pose = (time) => {
      skip ??= opened() ? 10 : 0;
      const t = time + skip;
      wheel.rotation.z = -easeInOut(clamp01(t / 0.7)) * Math.PI * 0.9;
      door.rotation.y = easeInOut(clamp01((t - 0.45) / 1.4)) * DOOR_OPEN;
      coins.forEach(({ coin, restY, delay }) => {
        const p = clamp01((t - delay) / 0.45);
        coin.visible = p > 0;
        coin.position.y = restY + (1 - easeOut(p)) * 0.9;
      });
      root.rotation.set(pointer.y * 0.05, pointer.x * 0.14, 0);
      return t < end;
    };
    return {
      update(t) {
        if (t > 0) calls.current.onOpened?.();
        return pose(t);
      },
    };
  }, [counts.a, counts.d]);
  useEffect(() => { calls.current.onStatus?.(status); }, [status]);

  return <canvas ref={canvasRef} className="dash-vault-live" data-status={status} />;
}
