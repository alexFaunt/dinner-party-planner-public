import { describe, expect, it } from 'vitest'
import { buildBars, describeChange, type Plan, type PlanEvent, parseClock, planSchema, schedule } from './engine'

// A tiny meal: roast goes in, comes out to rest, gets carved, then served with a side.
const plan: Plan = {
  meta: { deliveryTime: '10:00' },
  courses: [{ id: 'main', name: 'Main', time: '14:00', serveStep: 'serve' }],
  areas: [{ id: 'oven', name: 'Oven', temp: '180' }],
  dishes: [{ id: 'roast', name: 'Roast' }],
  steps: [
    {
      id: 'chop',
      dish: 'side',
      anchor: 'delivery',
      offsetMin: 10,
      workMin: 5,
      label: 'Chop',
      ingredients: [],
      actions: ['Chop'],
      area: 'counter',
      after: [],
      kind: 'prep',
      flex: 'early',
    },
    {
      id: 'in',
      dish: 'roast',
      anchor: 'main',
      offsetMin: -120,
      workMin: 0,
      label: 'In',
      ingredients: [],
      actions: ['In'],
      area: 'oven',
      after: [],
      kind: 'service',
      flex: 'early',
      then: { kind: 'cook', label: 'Roasting', doing: 'Roasting', area: 'oven', min: 60, until: 'out' },
    },
    {
      id: 'out',
      dish: 'roast',
      anchor: 'main',
      offsetMin: -60,
      workMin: 0,
      label: 'Out',
      ingredients: [],
      actions: ['Out'],
      area: 'oven',
      after: ['in'],
      kind: 'service',
      flex: 'early',
      then: { kind: 'wait', label: 'Resting', doing: 'Resting', area: 'counter', min: 50, minMin: 20, until: 'carve' },
    },
    {
      id: 'carve',
      dish: 'roast',
      anchor: 'main',
      offsetMin: -10,
      workMin: 10,
      label: 'Carve',
      ingredients: [],
      actions: ['Carve'],
      area: 'counter',
      after: ['out'],
      kind: 'service',
      flex: 'late',
    },
    {
      id: 'side',
      dish: 'side',
      anchor: 'main',
      offsetMin: -15,
      workMin: 0,
      label: 'Side',
      ingredients: [],
      actions: ['Side'],
      area: 'hob',
      after: ['chop'],
      kind: 'service',
      flex: 'late',
    },
    {
      id: 'serve',
      dish: 'roast',
      anchor: 'main',
      offsetMin: 0,
      workMin: 0,
      label: 'Serve',
      ingredients: [],
      actions: ['Serve'],
      area: 'table',
      after: ['carve', 'side'],
      kind: 'service',
      flex: 'late',
    },
  ],
}

const MAIN = 14 * 60
const startOf = (events: PlanEvent[], now: number, id: string) =>
  schedule(plan, events, now).steps.find((item) => item.step.id === id)?.start

describe('parseClock', () => {
  it('turns a clock time into minutes since midnight', () => {
    expect(parseClock('14:30')).toBe(870)
  })
})

describe('schedule', () => {
  it('plans each step at its anchor time plus its offset', () => {
    const now = 9 * 60
    expect(startOf([], now, 'chop')).toBe(610)
    expect(startOf([], now, 'out')).toBe(MAIN - 60)
    expect(schedule(plan, [], now).currentId).toBe('chop')
  })

  it('shortens the rest instead of moving the course when a delay fits', () => {
    const now = MAIN - 60
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'chop', at: 610 },
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'delay', stepId: 'out', until: now + 20, at: now },
    ]
    const result = schedule(plan, events, now)
    expect(startOf(events, now, 'out')).toBe(MAIN - 40)
    expect(startOf(events, now, 'carve')).toBe(MAIN - 10)
    expect(result.courses[0]?.time).toBe(MAIN)
    expect(result.courses[0]?.late).toBe(false)
  })

  it('moves the course and its late steps when the delay is bigger than the slack', () => {
    const now = MAIN - 60
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'chop', at: 610 },
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'delay', stepId: 'out', until: now + 45, at: now },
    ]
    const result = schedule(plan, events, now)
    // Out at -15, shortest rest 20, so carving starts at +5 instead of -10.
    expect(startOf(events, now, 'carve')).toBe(MAIN + 5)
    expect(result.courses[0]?.time).toBe(MAIN + 15)
    expect(result.courses[0]?.late).toBe(true)
    expect(startOf(events, now, 'side')).toBe(MAIN)
  })

  it('pushes later steps when the step they wait for is overdue', () => {
    const now = MAIN - 20
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'chop', at: 610 },
      { type: 'start', stepId: 'in', at: MAIN - 120 },
    ]
    // Out is 40 minutes overdue, so the rest can only start now.
    expect(startOf(events, now, 'carve')).toBe(MAIN)
    expect(schedule(plan, events, now).courses[0]?.time).toBe(MAIN + 10)
  })

  it('ends a running wait when the next step for it is planned to start', () => {
    const events: PlanEvent[] = [{ type: 'start', stepId: 'in', at: MAIN - 115 }]
    const roast = schedule(plan, events, MAIN - 100).steps.find((item) => item.step.id === 'in')
    expect(roast?.status).toBe('done')
    expect(roast?.processEnd).toBe(MAIN - 55)
  })

  it('stops waiting for a step that was skipped', () => {
    const now = MAIN - 5
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'start', stepId: 'out', at: MAIN - 60 },
      { type: 'start', stepId: 'carve', at: MAIN - 10 },
      { type: 'skip', stepIds: ['chop'], at: now },
    ]
    const result = schedule(plan, events, now)
    expect(result.steps.find((item) => item.step.id === 'chop')?.status).toBe('skipped')
    expect(result.currentId).toBe('side')
    expect(result.courses[0]?.time).toBe(MAIN)
  })

  it('uses a changed course time for every step tied to that course', () => {
    const events: PlanEvent[] = [{ type: 'course', course: 'main', time: MAIN + 30, at: 600 }]
    expect(startOf(events, 600, 'in')).toBe(MAIN - 90)
    expect(startOf(events, 600, 'chop')).toBe(610)
  })
})

describe('cooking steps', () => {
  const cooking: PlanEvent[] = [{ type: 'start', stepId: 'in', at: MAIN - 120 }]

  it('keeps food that is already cooking on its own time when the course moves later', () => {
    const later: PlanEvent = { type: 'course', course: 'main', time: MAIN + 30, at: MAIN - 100 }
    expect(startOf([...cooking, later], MAIN - 100, 'out')).toBe(MAIN - 60)
    expect(startOf([...cooking, later], MAIN - 100, 'carve')).toBe(MAIN + 20)
  })

  it('moves food that is not cooking yet along with the course', () => {
    const later: PlanEvent[] = [{ type: 'course', course: 'main', time: MAIN + 30, at: 600 }]
    expect(startOf(later, 600, 'in')).toBe(MAIN - 90)
    expect(startOf(later, 600, 'out')).toBe(MAIN - 30)
  })

  it('lets the cook add time by hand', () => {
    const more: PlanEvent = { type: 'delay', stepId: 'out', until: MAIN - 50, at: MAIN - 60 }
    expect(startOf([...cooking, more], MAIN - 60, 'out')).toBe(MAIN - 50)
  })

  it('rejects a recipe file where a cooking step has a shortest time', () => {
    const broken = structuredClone(plan)
    const roast = broken.steps.find((step) => step.id === 'in')
    Object.assign(roast?.then ?? {}, { minMin: 40 })
    expect(planSchema.safeParse(broken).success).toBe(false)
  })

  it('rejects a recipe file where a cooking step has a longest time', () => {
    const broken = structuredClone(plan)
    const roast = broken.steps.find((step) => step.id === 'in')
    Object.assign(roast?.then ?? {}, { maxMin: 90 })
    expect(planSchema.safeParse(broken).success).toBe(false)
  })

  it('rejects a recipe file where the step that ends the cooking does not wait for it', () => {
    const broken = structuredClone(plan)
    const out = broken.steps.find((step) => step.id === 'out')
    if (out) out.after = []
    expect(planSchema.safeParse(broken).success).toBe(false)
  })
})

describe('a wait length set by hand', () => {
  it('starts the next step when the wait ends, even if that is early', () => {
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'wait', stepId: 'in', min: 40, at: MAIN - 110 },
    ]
    expect(startOf(events, MAIN - 110, 'out')).toBe(MAIN - 80)
  })
})

describe('describeChange', () => {
  const started: PlanEvent[] = [
    { type: 'start', stepId: 'chop', at: 610 },
    { type: 'start', stepId: 'in', at: MAIN - 120 },
  ]
  const now = MAIN - 60

  it('says the rest got shorter and offers to move the course instead', () => {
    const delay: PlanEvent = { type: 'delay', stepId: 'out', until: now + 20, at: now }
    const notice = describeChange(schedule(plan, started, now), schedule(plan, [...started, delay], now))
    expect(notice).toEqual({
      lines: ['Roasting now runs 20 minutes longer, until 13:20.', 'Resting is cut from 50 to 30 minutes.'],
      alternative: { course: 'main', time: MAIN + 20, courseName: 'Main' },
    })
  })

  it('says the course moved when the delay is too big to hide', () => {
    const delay: PlanEvent = { type: 'delay', stepId: 'out', until: now + 45, at: now }
    const notice = describeChange(schedule(plan, started, now), schedule(plan, [...started, delay], now))
    expect(notice).toEqual({
      lines: [
        'Roasting now runs 45 minutes longer, until 13:45.',
        'Resting is cut from 50 to 20 minutes.',
        'Main moves from 14:00 to 14:15.',
      ],
      alternative: null,
    })
  })

  it('says nothing about a course that has just been served late', () => {
    const late = MAIN + 20
    const before: PlanEvent[] = [
      ...started,
      { type: 'start', stepId: 'out', at: now },
      { type: 'start', stepId: 'carve', at: MAIN },
      { type: 'start', stepId: 'side', at: MAIN },
    ]
    const served: PlanEvent = { type: 'start', stepId: 'serve', at: late }
    expect(describeChange(schedule(plan, before, late), schedule(plan, [...before, served], late))).toBeNull()
  })

  it('only reports the course move when the course is moved later', () => {
    const later: PlanEvent = { type: 'course', course: 'main', time: MAIN + 30, at: now }
    const notice = describeChange(schedule(plan, started, now), schedule(plan, [...started, later], now))
    expect(notice).toEqual({ lines: ['Main moves from 14:00 to 14:30.'], alternative: null })
  })

  it('says nothing when the cook ends a wait by hand', () => {
    const ended: PlanEvent = { type: 'finish', stepId: 'in', at: now - 10 }
    expect(describeChange(schedule(plan, started, now - 10), schedule(plan, [...started, ended], now - 10))).toBeNull()
  })

  it('gives nothing back when the plan did not get worse', () => {
    const early: PlanEvent = { type: 'start', stepId: 'out', at: now - 5 }
    expect(describeChange(schedule(plan, started, now), schedule(plan, [...started, early], now))).toBeNull()
  })
})

describe('pressing Done when the hands-on work is finished', () => {
  it('does not add the work time again before the next step', () => {
    // Carving takes 10 minutes. Done at the planned finish must leave serving on time.
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'chop', at: 615 },
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'start', stepId: 'out', at: MAIN - 60 },
      { type: 'start', stepId: 'side', at: MAIN - 15 },
      { type: 'start', stepId: 'carve', at: MAIN },
    ]
    expect(startOf(events, MAIN, 'serve')).toBe(MAIN)
    expect(schedule(plan, events, MAIN).courses[0]?.late).toBe(false)
  })

  it('expects a step that is under way to finish on plan, not to start again now', () => {
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'start', stepId: 'out', at: MAIN - 60 },
      { type: 'start', stepId: 'side', at: MAIN - 15 },
    ]
    expect(startOf(events, MAIN - 5, 'serve')).toBe(MAIN)
  })
})

describe('ending a wait by hand', () => {
  it('stops the timer and makes the next step due at that moment', () => {
    const events: PlanEvent[] = [
      { type: 'start', stepId: 'in', at: MAIN - 120 },
      { type: 'finish', stepId: 'in', at: MAIN - 90 },
    ]
    const result = schedule(plan, events, MAIN - 90)
    const roast = result.steps.find((item) => item.step.id === 'in')
    expect(roast?.processEndedAt).toBe(MAIN - 90)
    expect(startOf(events, MAIN - 90, 'out')).toBe(MAIN - 90)
    expect(buildBars(result, MAIN - 90).find((bar) => bar.key === 'in-then')?.state).toBe('done')
  })
})

describe('buildBars', () => {
  it('marks a wait as late once it runs past its planned end', () => {
    const events: PlanEvent[] = [{ type: 'start', stepId: 'in', at: MAIN - 120 }]
    const now = MAIN - 50
    const bars = buildBars(schedule(plan, events, now), now)
    expect(bars.find((bar) => bar.key === 'in-then')?.state).toBe('late')
    expect(bars.find((bar) => bar.key === 'out-then')?.state).toBe('todo')
  })
})
