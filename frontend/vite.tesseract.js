// Serves the receipt-scanner (tesseract.js) files from the app itself instead
// of the jsdelivr CDN, so scanning works offline and nothing is fetched from a
// third party. The files are copied from node_modules into
// dist/tesseract/<versions>/ at build time and served from node_modules in dev.
// They are NOT precached by the service worker (see globIgnores and the
// 'ocr-files' runtime rule in vite.config.js); the first scan caches them.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`));
const version = (name) => require(`${name}/package.json`).version;

const jsDir = pkgDir('tesseract.js');
const coreDir = pkgDir('tesseract.js-core');
const engDir = pkgDir('@tesseract.js-data/eng');

// Versions in the folder name: a library upgrade gets a new URL, so the
// CacheFirst rule never serves an old file with a new library.
export const TESSERACT_DIR = `tesseract/${version('tesseract.js')}_${version('tesseract.js-core')}_${version('@tesseract.js-data/eng')}`;

// LSTM-only engine (createWorker('eng', 1)); tesseract picks the best variant
// the device supports. The .wasm.js files have the WebAssembly built in.
const FILES = {
  'worker.min.js': path.join(jsDir, 'dist/worker.min.js'),
  'tesseract-core-relaxedsimd-lstm.wasm.js': path.join(coreDir, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
  'tesseract-core-simd-lstm.wasm.js': path.join(coreDir, 'tesseract-core-simd-lstm.wasm.js'),
  'tesseract-core-lstm.wasm.js': path.join(coreDir, 'tesseract-core-lstm.wasm.js'),
  'eng.traineddata.gz': path.join(engDir, '4.0.0_best_int/eng.traineddata.gz'),
};

export function tesseractAssets() {
  return {
    name: 'tesseract-assets',
    config() {
      return { define: { 'import.meta.env.VITE_TESSERACT_DIR': JSON.stringify(`/${TESSERACT_DIR}/`) } };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const prefix = `/${TESSERACT_DIR}/`;
        const url = (req.url || '').split('?')[0];
        const name = url.startsWith(prefix) ? url.slice(prefix.length) : '';
        if (!Object.hasOwn(FILES, name)) return next();
        const file = FILES[name];
        res.setHeader('Content-Type', file.endsWith('.gz') ? 'application/gzip' : 'text/javascript');
        fs.createReadStream(file).on('error', next).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(FILES)) {
        this.emitFile({ type: 'asset', fileName: `${TESSERACT_DIR}/${name}`, source: fs.readFileSync(file) });
      }
    },
  };
}
