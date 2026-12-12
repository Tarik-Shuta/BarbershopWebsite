import { defineConfig, type Plugin } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from "@tailwindcss/vite";

const CHUNK_WARNING_KB = 500;

/**
 * Vite's chunk size warning, minus the map. Mapbox GL is ~1.8 MB on its own and is
 * loaded only when a visitor opens the map on the home page, so its lazy chunk is
 * expected to be large. Every other chunk is still checked, and so is the map if it
 * ever ends up in a chunk that loads up front.
 */
function chunkSizeWarning(): Plugin {
  return {
    name: 'chunk-size-warning',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const kb = Buffer.byteLength(chunk.code) / 1000;
        if (kb <= CHUNK_WARNING_KB) continue;
        const lazyMap = chunk.isDynamicEntry && chunk.moduleIds.some((id) => id.includes('/node_modules/mapbox-gl/'));
        if (!lazyMap) this.warn(`${chunk.fileName} is ${Math.round(kb)} kB after minification (limit ${CHUNK_WARNING_KB} kB). Consider lazy-loading what it pulls in.`);
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
      tailwindcss(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    chunkSizeWarning(),
  ],
  build: {
    // Replaced by chunkSizeWarning() above.
    chunkSizeWarningLimit: Infinity,
  },
  server: {
    // Same-origin API in development, mirroring the production host rewrite.
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
    },
  },
})
