import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    // Turbo runs this suite beside the web tests and builds; under that load a
    // test that boots a Nest app can take past Vitest's default 5s to start.
    testTimeout: 15_000,
    // Half the cores each, so this suite and the web one together fit the machine.
    maxWorkers: '50%',
  },
});
