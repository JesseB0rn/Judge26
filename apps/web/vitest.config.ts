import { fileURLToPath } from 'node:url'
import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        environment: 'jsdom',
        exclude: [...configDefaults.exclude, 'e2e/**'],
        root: fileURLToPath(new URL('./', import.meta.url)),
        coverage: {
          provider: 'v8',
          include: ['src/**/*.{ts,vue}'],
          // Generated shadcn-vue primitives are vendored and not tested directly.
          exclude: ['src/components/ui/**', 'src/main.ts', 'src/test/**', '**/__tests__/**'],
          reporter: ['text', 'html', 'json-summary'],
          // Minimum for frontend code per ROADMAP.md, quality requirements.
          thresholds: { lines: 70 },
        },
      },
    }),
  ),
)
