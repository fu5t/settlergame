import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  // "standalone" builds the play-in-browser version: the whole game runs in the page.
  define: { __STANDALONE__: JSON.stringify(mode === 'standalone') },
  base: './',
  build: { assetsInlineLimit: 100_000_000, cssCodeSplit: false },
  server: {
    port: 5173,
    // During development, forward game traffic to the server on port 8080.
    proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } },
  },
}));
