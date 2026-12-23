import { defineConfig } from 'vite';

export default defineConfig({
  // A relative base, so the build works from a sub folder such as GitHub Pages.
  base: './',
  // main.js waits for the scene at the top level, which needs ES2022.
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
