import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4040',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:4040',
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
