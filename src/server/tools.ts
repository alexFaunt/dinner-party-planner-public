import { tool } from 'ai'
import { z } from 'zod'
import type { PlanView } from '../shared/plan'
import { addSteps, type EditResult, moveStep, removeSteps, setCourseTime, setMeal, updateStep } from './planEdits'
import { addStepsInput, moveStepInput, removeStepsInput, setCourseTimeInput, setMealInput, updateStepInput } from './toolSchemas'

/** How the tools reach the plan. The chat object supplies these. */
export type PlanAccess = {
  read: () => PlanView
  write: (view: PlanView) => void
  startCooking: () => string
}

/** The tools the model may call. Each one checks the change before it is saved. */
export function planTools(access: PlanAccess) {
  const save = <Input>(edit: (view: PlanView, input: Input) => EditResult, input: Input) => {
    const result = edit(access.read(), input)
    if (result.ok) access.write(result.view)
    return result
  }
  const run =
    <Input>(edit: (view: PlanView, input: Input) => EditResult) =>
    async (input: Input) => {
      const result = save(edit, input)
      return { ok: result.ok, message: result.message, problems: result.problems }
    }
  return {
    set_meal: tool({
      description: 'Save the course times, when guests arrive, and the kitchen areas. Call this once, before add_steps.',
      inputSchema: setMealInput,
      execute: run(setMeal),
    }),
    add_steps: tool({
      description: 'Add cooking steps to the plan. Send every step in one call. A step with an id that exists is replaced.',
      inputSchema: addStepsInput,
      // Busy times are sent only here. Sent after every edit, the model keeps moving steps about.
      execute: async (input) => {
        const result = save(addSteps, input)
        return { ok: result.ok, message: result.message, problems: result.problems, busyTimes: result.busyTimes }
      },
    }),
    update_step: tool({
      description: 'Change one step: its title, actions, area, hands-on minutes, or the minutes of cooking or waiting after it.',
      inputSchema: updateStepInput,
      execute: run(updateStep),
    }),
    move_step: tool({
      description: 'Move one step earlier or later. Steps that wait for it follow.',
      inputSchema: moveStepInput,
      execute: run(moveStep),
    }),
    remove_steps: tool({ description: 'Remove steps from the plan.', inputSchema: removeStepsInput, execute: run(removeSteps) }),
    set_course_time: tool({
      description: 'Change when one course is served. Its steps move with it.',
      inputSchema: setCourseTimeInput,
      execute: run(setCourseTime),
    }),
    start_cooking: tool({
      description: 'Mark cooking as started. Call this when the cook says they are starting to cook.',
      inputSchema: z.object({}),
      execute: async () => ({ ok: true, message: access.startCooking(), problems: [] }),
    }),
  }
}
