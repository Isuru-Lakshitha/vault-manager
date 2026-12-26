import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { tesseractAssets } from './vite.tesseract.js'

// One stamp per build (YYYYMMDD_HHMM, UTC) — read by src/main.jsx.
const BUILD_STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 13);

export default defineConfig({
  define: {
    'import.meta.env.VITE_BUILD_STAMP': JSON.stringify(BUILD_STAMP),
  },
  plugins: [
    react(),
    tesseractAssets(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',

      // Assets to always precache (app shell)
      includeAssets: ['icon-192.png', 'icon-512.png', 'icon-apple.png', 'favicon.svg'],

      workbox: {
        clientsClaim: true,   // New SW takes over all tabs immediately
        skipWaiting: true,    // Skip the waiting phase — no stale content
        cleanupOutdatedCaches: true,

        // Precache the app shell (all core JS/CSS chunks built by Vite)
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
        globIgnores: ['**/node_modules/**', '**/charts-*.js', '**/xlsx-*.js', '**/export-*.js', '**/pdfReport-*.js', '**/three-*.js', '**/pdf-*.js', '**/pdf.worker*', '**/tesseract/**', 'icon.jpg',
          // Public reading pages (plain HTML in public/): not part of the app.
          'about/**', 'guide/**', 'articles/**', 'contact/**', 'site/**'],
        // Never answer those pages, or files for search engines, with the app.
        navigateFallbackDenylist: [/^\/(about|guide|articles|contact|site)(\/|\?|$)/, /^\/(robots\.txt|sitemap\.xml|ads\.txt)$/],

        // Max precache file size (3 MB)
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,

        // Runtime caching rules
        runtimeCaching: [
          // Heavy chart, 3D (three, wide screens only) and PDF-reader (pdf.js + worker) chunks — cached on demand via StaleWhileRevalidate instead of upfront precaching
          {
            urlPattern: /\/assets\/(charts|three|pdf|pdf\.worker\.min)-.*\.m?js$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'lazy-chart-chunks',
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          },
          // Receipt scanner (tesseract) engine and English data, ~4 MB each and served
          // from the app itself: cached on the first scan, then scanning works offline.
          // Folder names carry the library versions, so CacheFirst never goes stale.
          {
            urlPattern: /\/tesseract\/[^/]+\/[^/]+$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ocr-files',
              cacheableResponse: { statuses: [200] },
              // Never keep an HTML page in place of a scanner file (e.g. a captive portal).
              plugins: [{ cacheWillUpdate: async ({ response }) => (response && !(response.headers.get('content-type') || '').includes('text/html') ? response : null) }],
              expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 180 }
            }
          },
          // Navigation requests: NetworkFirst ensures online users always get the freshest index.html with new chunk hashes
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'html-cache',
              networkTimeoutSeconds: 3,
            }
          },
          // Google Fonts — cache forever
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
          // NOTE: Firestore & Firebase Auth are intentionally NOT cached by the service worker.
          // Firestore's real-time channel uses long-polling; intercepting it breaks live sync.
          // Offline data is handled by Firestore's own IndexedDB persistence (see firebase.js).
          // Exchange rates API — StaleWhileRevalidate (use cached, refresh in bg)
          {
            urlPattern: /^https:\/\/api\.exchangerate-api\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'exchange-rates',
              expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 6 } // 6h
            }
          },
          // Crypto prices — StaleWhileRevalidate
          {
            urlPattern: /^https:\/\/api\.coingecko\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'crypto-prices',
              expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 2 } // 2h
            }
          }
        ]
      },

      manifest: {
        name: 'Vault Manager',
        short_name: 'Vault',
        description: 'Advanced Personal Finance & Money Manager — track spending, investments, bills & goals',
        theme_color: '#0d1422',
        background_color: '#0d1422',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait-primary',
        start_url: '/dashboard',
        scope: '/',
        id: 'com.vaultmanager.app',
        lang: 'en',
        categories: ['finance', 'productivity', 'utilities'],

        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ],

        // Android & iOS PWA home-screen long-press shortcuts
        shortcuts: [
          {
            name: 'Add expense',
            short_name: 'Add expense',
            url: '/dashboard?action=quick-add&type=expense',
            description: 'Record money you spent',
            icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: 'Add income',
            short_name: 'Add income',
            url: '/dashboard?action=quick-add&type=income',
            description: 'Record money you received',
            icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: '📲 Paste Bank SMS',
            short_name: 'Paste SMS',
            url: '/dashboard?action=paste-sms',
            description: 'Auto-fill transaction from bank SMS or voice',
            icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: '🧾 Pay Bills',
            short_name: 'Pay Bills',
            url: '/bills',
            description: 'View upcoming bills and mark as paid',
            icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: '📊 Cash-Flow Analytics',
            short_name: 'Analytics',
            url: '/analytics',
            description: 'View cash flow waterfall & spending breakdown',
            icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }]
          }
        ],

        // Related apps (optional — improves Play Store cross-promotion)
        prefer_related_applications: false,
      }
    })
  ],

  build: {
    // Clean dist/ before each build so SW precache only includes current build chunks
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    cssMinify: true,
    chunkSizeWarningLimit: 700,
    // Inline small assets directly in JS (< 4kb)
    assetsInlineLimit: 4096,
    modulePreload: {
      polyfill: false,
      resolveDependencies: (_filename, deps) =>
        deps.filter(
          (dep) =>
            !dep.includes('xlsx-') &&
            !dep.includes('export-') &&
            !dep.includes('pdfReport-') &&
            !dep.includes('charts-')
        ),
    },
    rolldownOptions: {
      output: {
        // Code splitting with explicit priorities. Higher priority claims a
        // module first, so shared runtime (React, react-is, the bundler's
        // dynamic-import preload helper) always lands in 'vendor' instead of
        // being pulled into a lazy feature chunk (charts, PDF export) and
        // dragging that whole chunk into the first page load.
        codeSplitting: {
          groups: [
            { name: 'vendor', priority: 100, test: (id) => id.includes('vite/preload-helper') || id.includes('commonjsHelpers') || /[\\/]node_modules[\\/](react|react-dom|react-is|scheduler|react-router|react-router-dom|lucide-react|react-hot-toast|goober)[\\/]/.test(id) },
            { name: 'firebase-firestore', priority: 90, test: /[\\/]node_modules[\\/](@firebase[\\/]firestore|firebase[\\/]firestore)/ },
            { name: 'firebase-auth', priority: 90, test: /[\\/]node_modules[\\/](@firebase[\\/]auth|firebase[\\/]auth)/ },
            { name: 'firebase-storage', priority: 90, test: /[\\/]node_modules[\\/](@firebase[\\/]storage|firebase[\\/]storage)/ },
            // Shared Firebase plumbing is claimed first (priority 95) so the
            // firestore group can't pull it in as a dependency; otherwise the
            // sign-in page would have to download the whole Firestore chunk.
            { name: 'firebase-core', priority: 95, test: /[\\/]node_modules[\\/](@firebase[\\/](app|app-check|util|logger|component|installations)|firebase[\\/](app|app-check)|idb|tslib)[\\/]/ },
            { name: 'firebase-core', priority: 80, test: /[\\/]node_modules[\\/](@firebase|firebase)[\\/]/ },
            // Feature-only libraries: loaded when the feature is opened.
            { name: 'charts', priority: 50, test: /[\\/]node_modules[\\/](recharts|d3-[^/\\]+|victory[^/\\]*|decimal\.js-light|eventemitter3|@reduxjs|redux|reselect|immer|use-sync-external-store|es-toolkit)[\\/]/ },
            { name: 'three', priority: 50, test: /[\\/]node_modules[\\/]three[\\/]/ },
            { name: 'xlsx', priority: 50, test: /[\\/]node_modules[\\/]xlsx[\\/]/ },
            { name: 'export', priority: 50, test: /[\\/]node_modules[\\/](jspdf|html2canvas|dompurify|canvg|fflate|core-js|raf|rgbcolor|stackblur-canvas|svg-pathdata|performance-now|@babel[\\/]runtime|regenerator-runtime)[\\/]/ },
          ],
        },
      },
    },
  },

  optimizeDeps: {
    include: [
      'react', 'react-dom', 'react-router-dom',
      'firebase/app', 'firebase/auth', 'firebase/firestore',
      'framer-motion', 'react-hot-toast'
    ],
  },
})
