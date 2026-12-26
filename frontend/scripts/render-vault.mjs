// Renders the vault picture layers in src/assets/vault/ from src/three/vaultModel.js.
//   npm run vault:render     (needs Google Chrome; run after changing the model)
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../src/assets/vault/', import.meta.url));
const server = await createServer({ configFile: fileURLToPath(new URL('../vite.browser.config.js', import.meta.url)), server: { port: 5191, strictPort: true, hmr: false } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>vault</title>' }));
  await page.goto('http://127.0.0.1:5191/blank');
  const { layers, layout } = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { RoomEnvironment } = await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
    const { createVault, lightVault, placeCamera, coinSpot, DOOR_OPEN } = await import('/src/three/vaultModel.js');
    const SIZE = 440, SS = 2;
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE * SS, SIZE * SS, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    placeCamera(camera);
    lightVault(THREE, scene);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const v = createVault(THREE, { accent: '#5b8def', success: '#3dbb84', danger: '#e5636b' });
    scene.add(v.root);
    const coin = { green: v.addCoin(-1, 0, true), red: v.addCoin(1, 0, true) };
    const parts = { body: v.body, door: v.door, coinGreen: coin.green, coinRed: coin.red };
    const pct = (n) => Number((n * 100).toFixed(2));

    // One part on its own, cropped to its pixels; the box is in % of the stage.
    const shoot = (name, quality) => {
      for (const [key, part] of Object.entries(parts)) part.visible = key === name;
      renderer.render(scene, camera);
      const small = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
      const g = small.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(canvas, 0, 0, SIZE, SIZE);
      const px = g.getImageData(0, 0, SIZE, SIZE).data;
      let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (px[(y * SIZE + x) * 4 + 3] > 4) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
      const crop = Object.assign(document.createElement('canvas'), { width: x1 - x0, height: y1 - y0 });
      crop.getContext('2d').drawImage(small, -x0, -y0);
      return { data: crop.toDataURL('image/webp', quality).split(',')[1], box: [x0, y0, x1 - x0, y1 - y0].map((n) => pct(n / SIZE)) };
    };
    const layers = { body: shoot('body', 0.8), doorClosed: shoot('door', 0.8), coinGreen: shoot('coinGreen', 0.85), coinRed: shoot('coinRed', 0.85) };
    v.wheel.rotation.z = -Math.PI * 0.9;
    v.door.rotation.y = DOOR_OPEN;
    layers.doorOpen = shoot('door', 0.8);

    const at = (p) => { const q = new THREE.Vector3(...p).project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2]; };
    const first = at(coinSpot(-1, 0, true));
    const layout = {
      coinStep: pct((first[1] - at(coinSpot(-1, 12, true))[1]) / 12),
      centreShift: pct(at(coinSpot(-1, 0, false))[0] - first[0]),
    };
    return { layers, layout };
  });
  await mkdir(OUT, { recursive: true });
  let total = 0;
  const boxes = {};
  for (const [name, { data, box }] of Object.entries(layers)) {
    const bytes = Buffer.from(data, 'base64');
    await writeFile(`${OUT}${name}.webp`, bytes);
    boxes[name] = box;
    total += bytes.length;
    console.log(name, bytes.length, 'bytes');
  }
  await writeFile(`${OUT}layout.json`, `${JSON.stringify({ ...layout, boxes }, null, 2)}\n`);
  console.log('total', total, 'bytes', layout);
} finally {
  await browser.close();
  await server.close();
}
