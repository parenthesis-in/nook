import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';

const root = import.meta.dirname;

/** Copies SQLite's wasm + OPFS proxy next to the bundled worker as a safety net. */
function copySqliteRuntime() {
  return {
    name: 'nook-copy-sqlite-runtime',
    closeBundle() {
      const out = resolve(root, 'dist/assets');
      mkdirSync(out, { recursive: true });
      const src = resolve(root, 'node_modules/@sqlite.org/sqlite-wasm/dist');
      for (const f of ['sqlite3.wasm', 'sqlite3-opfs-async-proxy.js']) {
        const target = resolve(out, f);
        if (existsSync(resolve(src, f))) copyFileSync(resolve(src, f), target);
      }
      // Log emitted asset names for easier debugging.
      if (existsSync(out)) {
        const files = readdirSync(out).filter((f) => /sqlite/i.test(f));
        console.log('[nook] sqlite runtime assets:', files.join(', '));
      }
    },
  };
}

export default defineConfig({
  root,
  base: './',
  plugins: [react(), copySqliteRuntime()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome116',
    sourcemap: false,
    minify: 'oxc',
    rollupOptions: {
      input: {
        newtab: resolve(root, 'newtab.html'),
        blocked: resolve(root, 'blocked.html'),
        offscreen: resolve(root, 'offscreen.html'),
        background: resolve(root, 'src/background.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: (asset) => {
          const name = asset.names?.[0] ?? '';
          if (name === 'sqlite3.wasm') return 'assets/sqlite3.wasm';
          if (name === 'sqlite3-opfs-async-proxy.js') return 'assets/sqlite3-opfs-async-proxy.js';
          if (/\.(woff2?|ttf|otf)$/i.test(name)) return 'assets/fonts/[name]-[hash][extname]';
          if (/\.(png|jpe?g|webp|avif|svg)$/i.test(name)) return 'assets/img/[name]-[hash][extname]';
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
    chunkSizeWarningLimit: 2000,
  },
  worker: {
    format: 'es',
    plugins: () => [react()],
  },
  server: {
    port: 5173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
});
