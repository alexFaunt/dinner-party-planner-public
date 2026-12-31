import { createAI } from 'agents/models/ai-sdk'
import type { LanguageModel } from 'ai'
import { MODEL_ID, MODEL_SOURCE } from './config'
import fixture from './fixtures/recorded.json'
import { recordedModel, recordingSchema } from './recordedModel'

/** The only place that decides which model answers: Workers AI, or the saved replies. */
export function pickModel(env: Env): LanguageModel {
  if (MODEL_SOURCE === 'recorded') return recordedModel(recordingSchema.parse(fixture.replies))
  if (!env.AI) throw new Error('Workers AI is not bound. It is left out when the replay model is used.')
  return createAI({ binding: env.AI })(MODEL_ID)
}
