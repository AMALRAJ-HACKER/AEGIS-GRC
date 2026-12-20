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
    // Listen on all interfaces so the Network URL works from the host machine.
    // Safe since vite 8 (dev-server RCE advisory 1253286 is fixed).
    host: true,
  },
});
