import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev rejimida /api so'rovlari lokal API serverga (4000-port) yo'naltiriladi
export default defineConfig({
  plugins: [react()],
  base: '/tg/',
  server: { port: 5175, proxy: { '/api': 'http://localhost:4000' } }
});
