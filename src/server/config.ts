/** The one model this prototype uses. Change it here. */
export const MODEL_ID = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

/** "recorded" replays saved answers and never calls Workers AI. */
export const MODEL_SOURCE: 'live' | 'recorded' = import.meta.env.VITE_MODEL_SOURCE === 'recorded' ? 'recorded' : 'live'

/** Most model calls allowed in one chat turn, so a confused model cannot loop. */
export const MAX_TOOL_ROUNDS = 6

export const MAX_OUTPUT_TOKENS = 4000

/** Only the newest messages are sent to the model, to fit its 24,000 token window. */
export const MAX_MODEL_MESSAGES = 24
