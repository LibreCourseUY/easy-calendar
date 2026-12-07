import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [preact()],
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
});
