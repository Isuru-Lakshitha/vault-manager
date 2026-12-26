/*
 * The Dashboard vault: a safe with a round door hinged on the left and two
 * stacks of coins inside. Shared by the live scene (DashboardVaultScene) and
 * scripts/render-vault.mjs, which renders the picture layers phones use, so
 * the two always match. After changing it, run `npm run vault:render`.
 *
 * Three.js is passed in, so importing this file never downloads it.
 */
export const VAULT_VIEW = { fov: 33, position: [1.3, 0.9, 11], target: [-0.88, 0, 0] };
export const DOOR_OPEN = -1.92; // radians, about 110°
const HOLE = 1.42;
const HINGE = [-1.5, 0, 0.62];
const COIN = { radius: 0.46, height: 0.125, gap: 0.013 };
const SHELF_Y = -0.92;

/** Where coin `i` of a stack rests. side: -1 assets, 1 debt; one stack alone sits in the middle. */
export function coinSpot(side, i, both) {
  return [both ? side * 0.5 : 0, SHELF_Y + COIN.height / 2 + i * (COIN.height + COIN.gap), 0.12];
}

export function placeCamera(camera) {
  camera.fov = VAULT_VIEW.fov;
  camera.position.set(...VAULT_VIEW.position);
  camera.lookAt(...VAULT_VIEW.target);
  camera.updateProjectionMatrix();
}

export function createVault(THREE, colors) {
  // Standard (not Physical) materials: far cheaper shaders, and with studio
  // reflections the metal looks the same at this size.
  const metal = (color, roughness = 0.3, metalness = 0.9) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness });
  const steel = metal(0x4d5a78, 0.36);
  const bright = metal(0xc4cde0, 0.22);
  const accent = metal(colors.accent, 0.32, 0.75);
  const dark = new THREE.MeshStandardMaterial({ color: 0x10182b, roughness: 0.75, metalness: 0.3, side: THREE.DoubleSide });

  const root = new THREE.Group();
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const disc = (radius, depth, segments = 64) => new THREE.CylinderGeometry(radius, radius, depth, segments).rotateX(Math.PI / 2);

  // Body: a rounded block with a round opening.
  const body = new THREE.Group();
  const s = 1.95, c = 0.42;
  const shape = new THREE.Shape();
  shape.moveTo(-s + c, -s);
  shape.lineTo(s - c, -s); shape.quadraticCurveTo(s, -s, s, -s + c);
  shape.lineTo(s, s - c); shape.quadraticCurveTo(s, s, s - c, s);
  shape.lineTo(-s + c, s); shape.quadraticCurveTo(-s, s, -s, s - c);
  shape.lineTo(-s, -s + c); shape.quadraticCurveTo(-s, -s, -s + c, -s);
  shape.holes.push(new THREE.Path().absarc(0, 0, HOLE, 0, Math.PI * 2, true));
  const shell = new THREE.ExtrudeGeometry(shape, { depth: 1.7, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 4, curveSegments: 40 });
  add(body, shell, steel, 0, 0, -1.25);
  add(body, new THREE.TorusGeometry(HOLE + 0.07, 0.07, 16, 72), accent, 0, 0, 0.54);
  add(body, new THREE.CylinderGeometry(HOLE + 0.02, HOLE + 0.02, 1.7, 56, 1, true).rotateX(Math.PI / 2), dark, 0, 0, -0.42);
  add(body, new THREE.CircleGeometry(HOLE + 0.05, 56), dark, 0, 0, -1.2);
  add(body, new THREE.BoxGeometry(2.14, 0.07, 1.1), bright, 0, SHELF_Y - 0.035, -0.1);
  for (const y of [-0.72, 0.72]) add(body, new THREE.CylinderGeometry(0.13, 0.13, 0.5, 24), bright, HINGE[0] - 0.2, y, HINGE[2] - 0.02);
  root.add(body);

  // Door: everything hangs off a group whose origin is the hinge.
  const door = new THREE.Group();
  door.position.set(...HINGE);
  const cx = -HINGE[0];
  add(door, disc(1.5, 0.26), steel, cx, 0, 0.05);
  add(door, new THREE.TorusGeometry(1.42, 0.085, 16, 72), bright, cx, 0, 0.17);
  add(door, disc(1.02, 0.06), accent, cx, 0, 0.2);
  add(door, new THREE.TorusGeometry(1.02, 0.035, 12, 64), bright, cx, 0, 0.23);
  // Inside of the door: a stepped plug with locking bolts, seen when it is open.
  add(door, disc(1.2, 0.16), bright, cx, 0, -0.15);
  add(door, disc(0.85, 0.06), accent, cx, 0, -0.26);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    add(door, new THREE.SphereGeometry(0.075, 14, 10), bright, cx + Math.cos(a) * 1.22, Math.sin(a) * 1.22, 0.19);
    if (i % 2 === 0) add(door, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 14).rotateZ(a + Math.PI / 2), bright, cx + Math.cos(a) * 1.02, Math.sin(a) * 1.02, -0.25);
  }
  const wheel = new THREE.Group();
  wheel.position.set(cx, 0, 0.36);
  add(wheel, new THREE.TorusGeometry(0.58, 0.06, 14, 56), bright);
  add(wheel, disc(0.2, 0.26, 32), bright);
  for (let i = 0; i < 3; i++) add(wheel, new THREE.CylinderGeometry(0.045, 0.045, 1.5, 12).rotateZ((i / 3) * Math.PI), bright);
  door.add(wheel);
  root.add(door);

  // Coins share one geometry; a thin bright edge keeps stacked coins apart.
  const { radius: R, height: H } = COIN;
  const edge = [[0, -H / 2], [R - 0.025, -H / 2], [R, -H / 2 + 0.025], [R, H / 2 - 0.025], [R - 0.025, H / 2], [R - 0.08, H / 2], [R - 0.1, H / 2 - 0.02], [0, H / 2 - 0.02]];
  const coinGeometry = new THREE.LatheGeometry(edge.map(([x, y]) => new THREE.Vector2(x, y)), 48);
  const coinMaterial = { '-1': metal(colors.success, 0.32, 0.7), 1: metal(colors.danger, 0.32, 0.7) };
  const addCoin = (side, i, both) => {
    const coin = add(root, coinGeometry, coinMaterial[side], ...coinSpot(side, i, both));
    coin.rotation.y = i * 1.7;
    return coin;
  };
  return { root, body, door, wheel, addCoin };
}

export function lightVault(THREE, scene, light = false) {
  scene.environmentIntensity = light ? 0.8 : 0.65;
  scene.add(new THREE.HemisphereLight(0xffffff, light ? 0xc3cde0 : 0x1a2238, light ? 0.8 : 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(3, 6, 7);
  scene.add(key);
  const inside = new THREE.PointLight(0xfff1d6, 9, 5);
  inside.position.set(0.5, 0.95, 1.1);
  scene.add(inside);
}
