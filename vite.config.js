import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev proxy: calls to /api and /socket.io are forwarded to the backend so
// VITE_API_URL=/api works locally with zero CORS friction. Production builds
// use VITE_API_URL pointing at the deployed API origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_BACKEND_URL || 'http://localhost:5000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: process.env.VITE_BACKEND_URL || 'http://localhost:5000',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 600,
  },
});
