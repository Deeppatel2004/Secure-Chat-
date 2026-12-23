import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Forwards /api requests from the frontend to the backend during development.
    proxy: { '/api': 'http://127.0.0.1:4000' },
  },
});