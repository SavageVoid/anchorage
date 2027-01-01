import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the Vite server forwards /api to a locally running backend,
// the same way nginx does in the container.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.API_TARGET ?? 'http://localhost:3000' },
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 300 },
});
