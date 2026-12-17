import { fileURLToPath } from 'node:url';

import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  // swc emits the decorator metadata Nest's dependency injection reads.
  plugins: [swc.vite({ include: /\.tsx?$/u, module: { type: 'es6' } })],
  resolve: { alias: { '@/': `${ROOT}src/`, '@test/': `${ROOT}test/` } },
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    setupFiles: ['vitest.setup.ts'],
    globalSetup: ['vitest.global-setup.ts'],
    // One database: files run one after another, each starting from empty tables.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html', 'cobertura'], // cobertura feeds diff-cover
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/main.ts', 'src/worker.ts', 'src/cli/**'],
      thresholds: { lines: 85, branches: 85, functions: 85, statements: 85 },
    },
  },
});
