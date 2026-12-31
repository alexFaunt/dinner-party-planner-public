import { z } from 'zod'

const clock = z.string().regex(/^\d{1,2}:\d{2}$/)
const course = z.enum(['starter', 'main', 'pudding'])

// An area the model made up falls back to the counter, so one odd word does not reject a whole plan.
const area = z.enum(['oven', 'hob', 'counter', 'fridge']).catch('counter')

export const setMealInput = z.object({
  courses: z
    .array(
      z.object({
        course,
        name: z.string().describe('What is served, e.g. "Leek and potato soup"'),
        time: clock.describe('24 hour time, e.g. "14:00"'),
      }),
    )
    .min(1),
  guestsArrive: clock.describe('24 hour time the guests arrive'),
  areas: z
    .array(z.string())
    .nullish()
    .describe('The kitchen areas the cook has, from: oven, hob, counter, fridge. Leave out unless the cook says one is missing.'),
})

// The model often sends null or an empty list where a field should be left out, so those are allowed.
export const stepInput = z.object({
  id: z.string().describe('Short unique id in kebab case, e.g. "chicken-in"'),
  dish: z.string().describe('Dish name, e.g. "Roast chicken"'),
  label: z.string().describe('Short title of the step'),
  area: area.describe('Where the hands-on work happens'),
  workMin: z.number().describe('Hands-on minutes for the cook'),
  actions: z.array(z.string()).nullish().describe('What to do, one short sentence each, with amounts'),
  course,
  minutesBeforeCourse: z.number().describe('How many minutes before the course is served this step starts'),
  after: z.array(z.string()).nullish().describe('Ids of steps that must be finished first. Can be empty.'),
  then: z
    .object({
      kind: z.enum(['cook', 'wait']).describe('"cook" for a fixed cooking time, "wait" for resting, chilling or keeping warm'),
      label: z.string().nullish().describe('e.g. "Chicken roasting"'),
      min: z.number().describe('Minutes it runs without the cook'),
      area: area.nullish(),
      until: z.string().nullish().describe('Id of the step that ends it, e.g. "chicken-out"'),
    })
    .nullish()
    .describe('What happens after the hands-on work without the cook. Leave out if nothing.'),
})

export const addStepsInput = z.object({ steps: z.array(stepInput).min(1) })

export const updateStepInput = z.object({
  id: z.string().describe('Id of the step to change'),
  label: z.string().nullish(),
  workMin: z.number().nullish().describe('New hands-on minutes'),
  actions: z.array(z.string()).nullish().describe('New full list of actions'),
  area: area.nullish(),
  thenMin: z.number().nullish().describe('New length in minutes of the cooking or waiting after this step'),
})

export const moveStepInput = z.object({
  id: z.string().describe('Id of the step to move'),
  minutesLater: z.number().describe('Minutes to move the step later. Use a negative number to move it earlier.'),
})

export const removeStepsInput = z.object({ ids: z.array(z.string()).min(1) })

export const setCourseTimeInput = z.object({ course, time: clock.describe('New serving time, 24 hour, e.g. "14:10"') })

export type SetMealInput = z.infer<typeof setMealInput>
export type StepInput = z.infer<typeof stepInput>
export type AddStepsInput = z.infer<typeof addStepsInput>
export type UpdateStepInput = z.infer<typeof updateStepInput>
export type MoveStepInput = z.infer<typeof moveStepInput>
export type RemoveStepsInput = z.infer<typeof removeStepsInput>
export type SetCourseTimeInput = z.infer<typeof setCourseTimeInput>
