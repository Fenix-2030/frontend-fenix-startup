import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // SCRUM-137: el resto del CSS sigue sin procesarse; solo `?raw` llega con su texto (tests de contrato CSS).
      css: { include: [/\.css\?raw$/] },
      include: ['src/**/*.test.{ts,tsx}'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/main.tsx', 'src/vite-env.d.ts', 'src/**/*.test.{ts,tsx}', 'src/test/**'],
        thresholds: {
          lines: 60,
          functions: 60,
          statements: 60,
          branches: 60,
        },
        reporter: ['text', 'text-summary'],
      },
    },
  }),
)
