import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin';

// Build output goes straight to the brain's ui-dist (served at /ui/ and /).
// The brain replaces __BRAND__, __BOOT__ and __LANG__ in index.html at serve time.
export default defineConfig({
  base: '/ui/',
  plugins: [
    stylex.vite({useCSSLayers: true}),
    react(),
  ],
  build: {
    outDir: '../brain/topg/ui-dist',
    emptyOutDir: true,
    sourcemap: false,
    assetsDir: 'assets',
    rollupOptions: { input: { index: 'index.html', bar: 'bar.html' } },   // bar: the NOCA bar, a small page of its own (src/noca)
  },
  // Dev: `npm run dev` serves the UI at http://127.0.0.1:5173/ui/ and forwards the brain's routes to the preview brain.
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(['/api', '/fonts', '/icons', '/logo.png', '/files'].map(p => [p, {target: 'http://127.0.0.1:8766', changeOrigin: true, ws: true}])),
  },
});
