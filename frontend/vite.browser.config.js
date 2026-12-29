import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {tesseractAssets} from './vite.tesseract.js';
import {fileURLToPath} from 'node:url';
const adapter=fileURLToPath(new URL('./test/browser/firestore.js',import.meta.url));
const aiScanStub=fileURLToPath(new URL('./test/browser/aiScan-stub.js',import.meta.url));
const pwaStub=fileURLToPath(new URL('./test/browser/pwa-register-stub.js',import.meta.url));
export default defineConfig({plugins:[{name:'isolated-test-data',enforce:'pre',configureServer(server){server.middlewares.use((req,res,next)=>{if(/^\/test\/browser\/(banksync|scan|shell|landing|login|verify|dashboard|accounts|transactions|cards|settings|analytics|budgets|goals|bills|loans|investments|recurring|pin)(\?.*)?$/.test(req.url || ''))req.url='/test/browser/index.html';next();});},resolveId(source){if(source==='virtual:pwa-register/react')return pwaStub;if(/(^|\/)utils\/aiScan(\.js)?$/.test(source))return aiScanStub;if(source==='firebase/firestore'||/(^|\/)firebase(?:App)?(?:\.js)?$/.test(source))return adapter;}},react(),tesseractAssets()],build:{rollupOptions:{input:fileURLToPath(new URL('./test/browser/index.html',import.meta.url))}},optimizeDeps:{entries:['test/browser/index.html']},server:{host:'127.0.0.1',port:5177,strictPort:true}});
