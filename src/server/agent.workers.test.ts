import { env, evictDurableObject, runInDurableObject } from 'cloudflare:test'
import { getAgentByName } from 'agents'
import { describe, expect, it, vi } from 'vitest'
import { courseTimes, formatClock, timeSteps } from '../shared/plan'
import { SAMPLE_ANSWER, SAMPLE_EDIT, SAMPLE_START } from '../shared/sample'
import type { PlannerAgent } from './agent'
import { openTestChat, type TestChat } from './agent.workers.helpers'
import fixture from './fixtures/recorded.json'
import { OPENING_MESSAGE } from './prompt'
import { NO_RECORDING } from './recordedModel'
import { loadView } from './store'

const { script } = fixture
const NINE = 9 * 60

async function chatWithPlan(id: string): Promise<TestChat> {
  const chat = await openTestChat(id)
  await chat.say(SAMPLE_ANSWER, NINE)
  return chat
}

function step(chat: TestChat, id: string) {
  const plan = chat.view()?.plan
  return plan ? timeSteps(plan).find((item) => item.step.id === id) : undefined
}

function mainCourseTime(chat: TestChat): string | undefined {
  const plan = chat.view()?.plan
  const main = plan ? courseTimes(plan).find((course) => course.id === 'main') : undefined
  return main ? formatClock(main.time) : undefined
}

describe('a new chat', () => {
  it('starts with the three opening questions and an empty plan', async () => {
    const chat = await openTestChat('new-chat')
    expect(await chat.transcript()).toEqual([`assistant: ${OPENING_MESSAGE}`])
    expect(chat.view()).toEqual({ plan: null, guestsArrive: null, doneAt: {}, cookingStartedAt: null })
    chat.close()
  })

  it('does not let a browser overwrite the plan', async () => {
    const chat = await openTestChat('no-overwrite')
    chat.sendRaw({ type: 'cf_agent_state', state: { plan: null, guestsArrive: '09:00', doneAt: {}, cookingStartedAt: 1 } })
    await chat.call('pressDone', ['no-such-step', NINE])
    expect(chat.view()).toEqual({ plan: null, guestsArrive: null, doneAt: {}, cookingStartedAt: null })
    chat.close()
  })
})

describe('building the plan by chat', () => {
  it('turns the pasted recipes into steps through the model tools', async () => {
    const chat = await chatWithPlan('build-plan')
    const view = chat.view()
    expect(view?.guestsArrive).toBe('12:30')
    expect(view?.plan?.courses.map((course) => `${course.id} ${course.time}`)).toEqual(['starter 13:00', 'main 14:00', 'pudding 15:15'])
    expect(view?.plan?.steps).toHaveLength(12)
    chat.close()
  })

  it('saves the plan in its own tables, apart from the chat messages', async () => {
    const chat = await chatWithPlan('plan-tables')
    const stub = await getAgentByName(env.PlannerAgent, 'plan-tables')
    const counts = await runInDurableObject(stub, (_instance: PlannerAgent, state) => ({
      areas: state.storage.sql.exec('SELECT COUNT(*) AS total FROM areas').one().total,
      courses: state.storage.sql.exec('SELECT COUNT(*) AS total FROM courses').one().total,
      steps: state.storage.sql.exec('SELECT COUNT(*) AS total FROM steps').one().total,
      stored: loadView(state.storage.sql),
    }))
    expect(counts.areas).toBe(4)
    expect(counts.courses).toBe(3)
    expect(counts.steps).toBe(12)
    expect(counts.stored).toEqual(chat.view())
    chat.close()
  })

  it('changes one step when the cook asks for more oven time, repairing a number the model sent as text', async () => {
    const chat = await chatWithPlan('edit-plan')
    const before = step(chat, 'roast-chicken-rub')
    await chat.say(SAMPLE_EDIT, NINE + 5)
    const after = step(chat, 'roast-chicken-rub')
    expect(after?.step.then?.min).toBe(110)
    expect(after?.start).toBe((before?.start ?? 0) - 20)
    expect(mainCourseTime(chat)).toBe('14:00')
    chat.close()
  })

  it('keeps the chat and the plan when the chat object restarts', async () => {
    const chat = await chatWithPlan('restart')
    const viewBefore = chat.view()
    const transcriptBefore = await chat.transcript()
    chat.close()
    await evictDurableObject(await getAgentByName(env.PlannerAgent, 'restart'), { webSockets: 'close' })
    const again = await openTestChat('restart')
    expect(await again.transcript()).toEqual(transcriptBefore)
    expect(again.view()).toEqual(viewBefore)
    again.close()
  })
})

describe('kitchen areas', () => {
  it('keeps only the areas the model saved, so the chart gets a lane for each', async () => {
    const chat = await openTestChat('no-fridge')
    await chat.say('Main at 14:00, roast chicken. Guests arrive at 12:30. I have no fridge. Recipes to follow.', NINE)
    expect(chat.view()?.plan?.areas.map((area) => area.name)).toEqual(['Oven', 'Hob', 'Counter'])
    chat.close()
  })

  it('draws the roast potatoes of the sample plan up to the main course', async () => {
    const chat = await chatWithPlan('potatoes')
    expect(step(chat, 'roast-potatoes-roast')?.thenEnd).toBe(14 * 60)
    chat.close()
  })
})

describe('logging', () => {
  it('logs one line for each model round', async () => {
    const log = vi.spyOn(console, 'log')
    const chat = await openTestChat('logging')
    await chat.say('What wine goes with chicken?', NINE)
    const rounds = log.mock.calls.map((call) => String(call[0])).filter((line) => line.startsWith('{"event":"model_round"'))
    log.mockRestore()
    expect(rounds.map((line) => JSON.parse(line))).toEqual([
      { event: 'model_round', finish: 'stop', calls: [], results: [], neurons: null, usage: expect.any(Object) },
    ])
    chat.close()
  })
})

describe('two browsers and odd messages', () => {
  it('shows the same plan in a second browser that has the chat open', async () => {
    const first = await openTestChat('two-browsers')
    const second = await openTestChat('two-browsers')
    await first.say(SAMPLE_ANSWER, NINE)
    expect(second.view()?.plan?.steps).toHaveLength(12)
    expect(second.view()).toEqual(first.view())
    first.close()
    second.close()
  })

  it('says so when the replay model has no saved answer', async () => {
    const chat = await openTestChat('no-answer')
    await chat.say('What wine goes with chicken?', NINE)
    expect((await chat.transcript()).at(-1)).toBe(`assistant: ${NO_RECORDING}`)
    expect(chat.view()?.plan).toBe(null)
    chat.close()
  })
})

describe('cooking', () => {
  async function cookingChat(id: string): Promise<TestChat> {
    const chat = await chatWithPlan(id)
    await chat.say(SAMPLE_EDIT, NINE + 5)
    await chat.call('startCooking', [script.startAt])
    return chat
  }

  it('starts cooking from the button without calling the model', async () => {
    const chat = await cookingChat('start-button')
    expect(chat.view()?.cookingStartedAt).toBe(script.startAt)
    expect((await chat.transcript()).at(-1)).toBe(`assistant: Cooking started at ${formatClock(script.startAt)}.`)
    chat.close()
  })

  it('starts cooking when the cook says so in chat, using the time sent with the message', async () => {
    const chat = await chatWithPlan('start-chat')
    await chat.say(SAMPLE_START, 10 * 60 + 50)
    expect(chat.view()?.cookingStartedAt).toBe(10 * 60 + 50)
    expect((await chat.transcript()).at(-1)).toBe('assistant: Cooking has started. Good luck!')
    chat.close()
  })

  it('saves a Done that is on time and adds a note, with no model reply', async () => {
    const chat = await cookingChat('done-on-time')
    await chat.call('pressDone', [script.onTime.id, script.onTime.at])
    expect(chat.view()?.doneAt).toEqual({ [script.onTime.id]: script.onTime.at })
    expect((await chat.transcript()).slice(-2)).toEqual([
      `user: [${script.onTime.label}](step ${script.onTime.id}) done at ${formatClock(script.onTime.at)}`,
      'assistant: Saved. The plan is unchanged.',
    ])
    chat.close()
  })

  it('asks the model when a step is done more than 5 minutes late', async () => {
    const chat = await cookingChat('done-late')
    const planBefore = chat.view()?.plan
    await chat.call('pressDone', [script.late.id, script.late.at])
    expect(chat.view()?.doneAt).toEqual({ [script.late.id]: script.late.at })
    // A late Done moves nothing by itself. Only a tool call from the model changes the plan.
    expect(chat.view()?.plan).toEqual(planBefore)
    expect((await chat.transcript()).slice(-2)).toEqual([
      `user: [${script.late.label}](step ${script.late.id}) done at ${formatClock(script.late.at)}`,
      'assistant: That is 12 minutes behind, but the soup only needs to simmer for 25 minutes and is not blended until 12:30. Nothing needs to change.',
    ])
    chat.close()
  })

  it('asks the model when the cook needs more time, and its tool calls move the plan', async () => {
    const chat = await cookingChat('more-time')
    await chat.call('pressMoreTime', [script.moreTime.id, script.moreTime.at])
    expect(chat.view()?.doneAt).toEqual({})
    expect(step(chat, script.moreTime.id)?.step.workMin).toBe(15)
    expect(mainCourseTime(chat)).toBe('14:05')
    expect((await chat.transcript()).at(-2)).toBe(
      `user: [${script.moreTime.label}](step ${script.moreTime.id}) needs more time at ${formatClock(script.moreTime.at)}`,
    )
    chat.close()
  })
})
