import { bindings, defineConfig, defineWorker, exports } from 'cf/config'
import * as entrypoint from './src/server/index.ts' with { type: 'cf-worker' }

// Workers AI has no local copy, so its binding needs a Cloudflare login even in dev.
// The replay model never calls it, so the binding is left out and tests need no login.
const usesRecordedModel = process.env.VITE_MODEL_SOURCE === 'recorded'

const worker = defineWorker({
  name: 'dinner-party-planner',
  entrypoint,
  compatibilityDate: '2026-12-01',
  compatibilityFlags: ['nodejs_compat'],
  assets: {
    notFoundHandling: 'single-page-application',
    runWorkerFirst: ['/api/*', '/agents/*'],
  },
  exports: {
    PlannerAgent: exports.durableObject({ storage: 'sqlite' }),
  },
})

const plannerAgent = bindings.durableObject({ worker, exportName: 'PlannerAgent' })

export default defineConfig({
  worker: {
    ...worker,
    env: usesRecordedModel ? { PlannerAgent: plannerAgent } : { PlannerAgent: plannerAgent, AI: bindings.ai({ dev: { remote: true } }) },
  },
})
