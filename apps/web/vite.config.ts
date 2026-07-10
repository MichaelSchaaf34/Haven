import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The dev server proxies API + WS traffic to the Fastify server so the
// browser only ever talks to one origin (no CORS pain, cookies work at M1).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
      '/ws': { target: 'ws://localhost:3001', ws: true },
    },
  },
});
