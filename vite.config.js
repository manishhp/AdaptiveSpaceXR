import { defineConfig } from 'vite';

export default defineConfig({
  server: { open: false },
  build: { chunkSizeWarningLimit: 1200 },
});
