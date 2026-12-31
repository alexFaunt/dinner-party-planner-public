import { cloudflareTest } from '@cloudflare/vitest-plugin'
import react from '@vitejs/plugin-react'
import agents from 'agents/vite'
import { defineConfig } from 'vitest/config'

// Tests always use the replay model, so they never call Workers AI and need no Cloudflare login.
process.env.VITE_MODEL_SOURCE = 'recorded'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/shared/**/*.test.ts', 'src/server/**/*.test.ts', 'scripts/**/*.test.ts'],
          exclude: ['**/*.workers.test.ts'],
        },
      },
      {
        plugins: [react()],
        test: { name: 'ui', environment: 'jsdom', include: ['src/client/**/*.test.{ts,tsx}'] },
      },
      {
        plugins: [agents(), cloudflareTest({ config: './cloudflare.config.ts' })],
        define: { 'import.meta.env.VITE_MODEL_SOURCE': JSON.stringify('recorded') },
        test: { name: 'workers', include: ['src/**/*.workers.test.ts'] },
      },
    ],
  },
})
