import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';

// The dev server proxies API + WS traffic to the Fastify server so the
// browser only ever talks to one origin (no CORS pain, cookies work at M1).
export default defineConfig(({ mode }) => {
  // read the repo-root .env (Vite normally only sees VITE_* vars next to it)
  const env = loadEnv(mode, path.resolve(__dirname, '../..'), '');
  const publicHosts = (env.HAVEN_PUBLIC_URL ?? '')
    .split(',')
    .map((u) => {
      try {
        return new URL(u.trim()).hostname;
      } catch {
        return '';
      }
    })
    .filter(Boolean);

  return {
    plugins: [react()],
    server: {
      port: 5173,
      // Vite answers only to "localhost" by default (DNS-rebinding guard).
      // Remote access arrives through `tailscale serve` with the Host header
      // set to your machine's Tailscale name, so allow exactly those names.
      // The server still only LISTENS on localhost: nothing on your Wi-Fi
      // can reach it, only devices signed in to your tailnet via Tailscale.
      // `.ts.net` names are issued by Tailscale, so an attacker can't point one at you.
      allowedHosts: ['.ts.net', ...publicHosts],
      proxy: {
        '/api': { target: 'http://localhost:3001', changeOrigin: true },
        '/ws': { target: 'ws://localhost:3001', ws: true },
      },
    },
  };
});
