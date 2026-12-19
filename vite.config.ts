import { defineConfig } from 'vite';

// Relative base so the build works from any static host path (GitHub Pages, itch.io).
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 2000,
  },
});
