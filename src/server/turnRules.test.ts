import { describe, expect, it } from 'vitest'
import { pressTime, repairToolInput, toolsForRound, wantsToStart } from './turnRules'

describe('wantsToStart', () => {
  it('is true when the cook says they are starting to cook', () => {
    expect(wantsToStart("OK, I'm starting to cook now")).toBe(true)
  })

  it('is true for short ways of saying it', () => {
    expect(wantsToStart("OK, I'm starting now")).toBe(true)
    expect(wantsToStart('I am cooking now')).toBe(true)
    expect(wantsToStart("Let's begin")).toBe(true)
    expect(wantsToStart('ok lets start')).toBe(true)
  })

  it('is false for a message that only talks about cooking times', () => {
    expect(wantsToStart('Cook the chicken for 20 more minutes')).toBe(false)
  })

  it('is false when "start" is about a step or the guests', () => {
    expect(wantsToStart('Start the potatoes 10 minutes earlier')).toBe(false)
    expect(wantsToStart('Guests start arriving at 12:30')).toBe(false)
  })
})

describe('pressTime', () => {
  it('reads the time from a Done press', () => {
    expect(pressTime('[Rub chicken](step roast-chicken-rub) done at 11:32')).toBe(11 * 60 + 32)
  })

  it('reads the time from a Need more time press', () => {
    expect(pressTime('[Roasting](step chicken-in) needs more time at 13:05')).toBe(13 * 60 + 5)
  })

  it('reads the time when the label has brackets or is empty', () => {
    expect(pressTime('[Rest (10 min): keep at 60C](step chicken-in) done at 13:05')).toBe(13 * 60 + 5)
    expect(pressTime('[](step chicken-in) done at 13:05')).toBe(13 * 60 + 5)
  })

  it('is null for a typed message', () => {
    expect(pressTime('Move the soup to 13:05')).toBe(null)
    expect(pressTime('[note](step 2) I put it in at 11:32')).toBe(null)
  })
})

describe('toolsForRound', () => {
  it('offers every tool except start_cooking at the start of a normal turn', () => {
    expect(toolsForRound({ round: 0, maxRounds: 6, askedToStart: false, fromButton: false, saved: [] })).toEqual([
      'set_meal',
      'add_steps',
      'update_step',
      'move_step',
      'remove_steps',
      'set_course_time',
    ])
  })

  it('offers start_cooking only when the cook asked to start', () => {
    expect(toolsForRound({ round: 0, maxRounds: 6, askedToStart: true, fromButton: false, saved: [] }).includes('start_cooking')).toBe(true)
  })

  it('takes set_meal away once it has saved, so the model cannot repeat it', () => {
    expect(toolsForRound({ round: 1, maxRounds: 6, askedToStart: false, fromButton: false, saved: ['set_meal'] })).toEqual([
      'add_steps',
      'update_step',
      'move_step',
      'remove_steps',
      'set_course_time',
    ])
  })

  it('offers only the small edit tools after a button press, so the plan is not rebuilt', () => {
    expect(toolsForRound({ round: 0, maxRounds: 6, askedToStart: false, fromButton: true, saved: [] })).toEqual([
      'update_step',
      'move_step',
      'remove_steps',
      'set_course_time',
    ])
  })

  it('offers no tools once cooking has started in this turn, so the plan is left alone', () => {
    expect(toolsForRound({ round: 1, maxRounds: 6, askedToStart: true, fromButton: false, saved: ['start_cooking'] })).toEqual([])
  })

  it('does not offer start_cooking after a button press, even when the step name says start cooking', () => {
    expect(toolsForRound({ round: 0, maxRounds: 6, askedToStart: true, fromButton: true, saved: [] })).toEqual([
      'update_step',
      'move_step',
      'remove_steps',
      'set_course_time',
    ])
  })

  it('offers no tools in the last round, so the turn always ends with words', () => {
    expect(toolsForRound({ round: 5, maxRounds: 6, askedToStart: true, fromButton: false, saved: [] })).toEqual([])
  })
})

describe('repairToolInput', () => {
  it('turns a list that was sent as text back into a list', () => {
    const broken = JSON.stringify({ courses: '[{"course": "main", "time": "14:00"}]', guestsArrive: '12:30' })
    expect(repairToolInput(broken)).toBe('{"courses":[{"course":"main","time":"14:00"}],"guestsArrive":"12:30"}')
  })

  it('repairs text lists that sit inside other lists', () => {
    const broken = JSON.stringify({ steps: [{ id: 'a', after: '[]' }] })
    expect(repairToolInput(broken)).toBe('{"steps":[{"id":"a","after":[]}]}')
  })

  it('turns a number that was sent as text back into a number', () => {
    expect(repairToolInput('{"id":"chicken-in","thenMin":"110"}')).toBe('{"id":"chicken-in","thenMin":110}')
  })

  it('leaves an id alone even when it looks like a number', () => {
    expect(repairToolInput('{"id":"12","label":"7"}')).toBe(null)
  })

  it('gives null when there is nothing to repair', () => {
    expect(repairToolInput('{"id":"gravy","label":"[optional] Make gravy"}')).toBe(null)
  })

  it('gives null when the input is not JSON at all', () => {
    expect(repairToolInput('not json')).toBe(null)
  })
})
