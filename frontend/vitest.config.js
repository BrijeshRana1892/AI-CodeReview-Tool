import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    css: false,
    coverage: {
      include: ['src/**'],
      exclude: ['src/main.jsx'],
      thresholds: { lines: 70, statements: 70 },
    },
  },
});
