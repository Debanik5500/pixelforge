import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Dev and preview both use port 5203 (strict, so a clash fails loudly).
export default defineConfig({
  plugins: [react()],
  server: { port: 5203, strictPort: true },
  preview: { port: 5203, strictPort: true },
  build: { target: 'es2022' },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
  },
});
