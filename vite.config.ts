import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    port: 5173,
    // Localhost only by default: vite 5 has an open RCE advisory for network-exposed
    // dev servers (see audit-allowlist.json). For LAN/device testing run
    // `VITE_DEV_HOST=0.0.0.0 npm run dev` on a trusted network.
    host: process.env.VITE_DEV_HOST || 'localhost',
  },
});
