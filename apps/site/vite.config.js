import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Asosiy sayt (sanindustrypharm.uz). Dev rejimida /api so'rovlari lokal API'ga yo'naltiriladi.
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: { port: 5176, proxy: { '/api': 'http://localhost:4000' } }
});
