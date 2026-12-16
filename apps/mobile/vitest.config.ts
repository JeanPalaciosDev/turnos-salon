import { defineConfig } from 'vitest/config';

// Tests de repositorios con una base WatermelonDB en memoria (src/test/setup.ts).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
