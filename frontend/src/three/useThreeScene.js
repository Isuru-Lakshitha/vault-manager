import { useEffect, useRef, useState } from 'react';

/*
 * Shared Three.js plumbing for the app's 3D scenes (Login, Dashboard,
 * Analytics). Three.js is imported on demand, so it lands in its own chunk
 * and only loads on pages that show a scene.
 *
 *   const { canvasRef, status } = useThreeScene(build, [deps]);
 *   <canvas ref={canvasRef} />  // status: 'loading' | 'ready' | 'unsupported'
 *
 * `build(ctx)` creates the scene once and returns { update(t, dt), dispose? }.
 * `update` returns false once nothing moves any more: drawing then stops until
 * the pointer moves, the canvas resizes or it comes back into view.
 * ctx = { THREE, scene, camera, renderer, colors, reduced, pointer, size }.
 *
 * Built in: transparent canvas (the glass card behind shows through), DPR
 * capped for battery, resize via ResizeObserver, no rendering while
 * off-screen or the tab is hidden, a single still frame for
 * prefers-reduced-motion, theme colours from CSS tokens (rebuilt when the
 * theme changes), and full disposal on unmount.
 */
export function readThemeColors() {
  const cs = getComputedStyle(document.body);
  const v = (name, fallback) => (cs.getPropertyValue(name).trim() || fallback);
  return {
    accent: v('--mm-accent', '#5b8def'),
    accent2: '#8b7cf6',
    success: v('--mm-success', '#3dbb84'),
    danger: v('--mm-danger', '#e5636b'),
    text: v('--mm-text', '#e8eaed'),
    text2: v('--mm-text-2', '#a6adb8'),
    light: document.body.classList.contains('light-mode'),
  };
}

// WebGL drawn by the CPU instead of a GPU (no GPU, a blocklisted driver,
// a VM or remote desktop, headless test browsers). Compiling the scenes'
// shaders there freezes the whole page for seconds, so we skip the 3D.
const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;

let glOk; // the answer can't change during a session, so probe once

function webglAvailable() {
  if (glOk !== undefined) return glOk;
  let gl = null;
  try {
    if (!window.WebGLRenderingContext) return (glOk = false);
    const c = document.createElement('canvas');
    const opts = { failIfMajorPerformanceCaveat: true };
    gl = c.getContext('webgl2', opts) || c.getContext('webgl', opts);
    if (!gl) return (glOk = false);
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    return (glOk = !SOFTWARE_GL.test(name));
  } catch { return (glOk = false); } finally {
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ignore */ } // free the probe (browsers cap live contexts)
  }
}

export function useThreeScene(build, deps = []) {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [restores, setRestores] = useState(0); // bumped when a lost GPU context comes back
  const [themeKey, setThemeKey] = useState(() => (typeof document !== 'undefined' && document.body.classList.contains('light-mode') ? 'light' : 'dark'));

  // Rebuild when light/dark flips.
  useEffect(() => {
    const mo = new MutationObserver(() => setThemeKey(document.body.classList.contains('light-mode') ? 'light' : 'dark'));
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (!webglAvailable()) { setStatus('unsupported'); return undefined; }
    let disposed = false;
    setStatus('loading');
    let cleanup = () => {};

    import('three').then((THREE) => {
      if (disposed || !canvasRef.current) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
      } catch { setStatus('unsupported'); return; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
      const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
      const size = { w: 1, h: 1 };
      const ctx = { THREE, scene, camera, renderer, colors: readThemeColors(), reduced, pointer, size, alive: true };
      // 5: a scene that fails to build must not leak its renderer.
      let api;
      try { api = build(ctx) || {}; } catch { renderer.dispose(); setStatus('unsupported'); return; }

      const resize = () => {
        const r = canvas.getBoundingClientRect();
        size.w = Math.max(1, Math.round(r.width)); size.h = Math.max(1, Math.round(r.height));
        renderer.setSize(size.w, size.h, false);
        camera.aspect = size.w / size.h;
        camera.updateProjectionMatrix();
        api.resize?.(size.w, size.h);
        if (!ready) return;
        renderer.render(scene, camera); // resizing clears the canvas
        play();
      };

      // Gentle pointer parallax (eased toward the target each frame).
      const onPointer = (e) => {
        const r = canvas.getBoundingClientRect();
        if (!r.width || !r.height) return; // hidden canvas: avoid ±Infinity/NaN
        const clamp = (v) => Math.max(-1, Math.min(1, v));
        // Measured against the canvas but heard page-wide, so clamp to [-1, 1].
        pointer.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1);
        pointer.ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1);
        play();
      };

      let ready = false;
      let lost = false;
      let running = false;
      let visible = true;
      let raf = 0;
      let last = 0;
      let time = 0; // drawn time only, so a pause never skips an animation
      const frame = (now) => {
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
        time += dt;
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 4);
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 4);
        const moving = api.update?.(time, dt) !== false
          || Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y) > 0.002;
        renderer.render(scene, camera);
        if (moving) raf = requestAnimationFrame(frame);
        else running = false;
      };
      const play = () => { if (ready && !running && !reduced && visible && !document.hidden) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); } };
      const pause = () => { running = false; cancelAnimationFrame(raf); };

      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
      const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) play(); else pause(); });
      io.observe(canvas);
      const onVis = () => (document.hidden ? pause() : play());
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('pointermove', onPointer, { passive: true });

      const onLost = () => { lost = true; pause(); setStatus('loading'); };
      const onRestored = () => setRestores((n) => n + 1);
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);

      resize();
      // Lighting and shaders are prepared before the first frame, so the scene
      // fades in finished instead of freezing the page or flashing unlit.
      const prepared = Promise.resolve(ctx.lighting)
        .then(() => (ctx.alive ? renderer.compileAsync(scene, camera) : null));
      prepared.then(() => {
        if (!ctx.alive || lost) return; // a lost context rebuilds when it is restored
        ready = true;
        api.update?.(reduced ? 10 : 0, 0); // starting pose, or the settled one as a still
        renderer.render(scene, camera);
        play();
        setStatus('ready');
      }).catch(() => { if (ctx.alive) setStatus('unsupported'); });

      const free = () => {
        api.dispose?.();
        scene.traverse((o) => {
          o.geometry?.dispose?.();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          mats.forEach((m) => { Object.values(m).forEach((val) => val?.isTexture && val.dispose()); m.dispose(); });
        });
        scene.environment?.dispose?.();
        renderer.dispose();
      };
      cleanup = () => {
        ctx.alive = false;
        pause(); ro.disconnect(); io.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('pointermove', onPointer);
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
        // Three.js polls the materials while compiling; free them only after that.
        prepared.then(free, free);
      };
    }).catch(() => setStatus('unsupported'));

    return () => { disposed = true; cleanup(); };
  }, [themeKey, restores, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  return { canvasRef, status };
}

/** Image-based lighting so glass and metal have something to reflect. */
export async function addStudioLighting(ctx) {
  const { THREE, scene, renderer } = ctx;
  const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
  if (!ctx.alive) return false; // scene was torn down while loading
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose(); // frees the room's GPU geometry/materials
  pmrem.dispose();
  return true;
}

/** Start loading the lighting; useThreeScene waits for it before the first frame. */
export function lightAndRender(ctx) {
  ctx.lighting = addStudioLighting(ctx).catch(() => {}); // plain lights still work without it
}
