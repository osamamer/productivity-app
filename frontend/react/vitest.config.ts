import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(viteConfig, defineConfig({
    define: {
        // Production code reads `global`; Vite's `{}` replacement breaks Node globals under jsdom.
        global: 'globalThis',
    },
    test: {
        environment: 'jsdom',
        include: ['src/**/*.test.{ts,tsx}'],
        setupFiles: ['src/test/setup.ts'],
        env: { TZ: 'UTC', VITE_API_URL: 'http://api.test' },
        restoreMocks: true,
        // renderPage reloads a whole page's modules per test; the first, cold load can pass the 5s default.
        testTimeout: 20_000,
    },
}));
