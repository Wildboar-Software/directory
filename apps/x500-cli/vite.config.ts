/// <reference types='vitest' />

import { defineConfig } from "vite";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
    root: __dirname,
    cacheDir: "../../node_modules/.vite/apps/x500-cli",
    plugins: [nxReadySignal()],
    test: {
        name: "x500-cli",
        watch: false,
        globals: true,
        environment: "node",
        include: ["{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
        reporters: ["default"],
        fileParallelism: false,
    },
}));
