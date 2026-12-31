import { z } from 'zod'
import { planSchema } from '../shared/engine'
import { AREAS, type PlanView } from '../shared/plan'

const mealRow = z.object({ key: z.string(), value: z.string() })
const courseRow = z.object({ id: z.string(), name: z.string(), time: z.string(), serve_step: z.string() })
const dishRow = z.object({ id: z.string(), name: z.string() })
const areaRow = z.object({ id: z.string(), name: z.string() })
const stepRow = z.object({
  id: z.string(),
  dish: z.string(),
  label: z.string(),
  area: z.string(),
  anchor: z.string(),
  offset_min: z.number(),
  work_min: z.number(),
  kind: z.string(),
  flex: z.string(),
  actions: z.string(),
  after: z.string(),
  then_json: z.string().nullable(),
  done_at: z.number().nullable(),
})

/** Makes the plan tables. The chat messages have their own table, made by the Agents SDK. */
export function createTables(sql: SqlStorage): void {
  sql.exec('CREATE TABLE IF NOT EXISTS meal (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  sql.exec(
    'CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, time TEXT NOT NULL, serve_step TEXT NOT NULL)',
  )
  sql.exec('CREATE TABLE IF NOT EXISTS areas (id TEXT PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL)')
  sql.exec('CREATE TABLE IF NOT EXISTS dishes (id TEXT PRIMARY KEY, name TEXT NOT NULL)')
  sql.exec(`CREATE TABLE IF NOT EXISTS steps (
    id TEXT PRIMARY KEY, position INTEGER NOT NULL, dish TEXT NOT NULL, label TEXT NOT NULL, area TEXT NOT NULL,
    anchor TEXT NOT NULL, offset_min REAL NOT NULL, work_min REAL NOT NULL, kind TEXT NOT NULL, flex TEXT NOT NULL,
    actions TEXT NOT NULL, after TEXT NOT NULL, then_json TEXT, done_at REAL)`)
}

export function loadView(sql: SqlStorage): PlanView {
  const meal = new Map(
    sql
      .exec('SELECT key, value FROM meal')
      .toArray()
      .map((row) => mealRow.parse(row))
      .map((row) => [row.key, row.value]),
  )
  const guestsArrive = meal.get('guests_arrive') ?? null
  const startedOrUndefined = meal.get('cooking_started_at')
  const cookingStartedAt = startedOrUndefined === undefined ? null : Number(startedOrUndefined)
  const courses = sql
    .exec('SELECT id, name, time, serve_step FROM courses ORDER BY position')
    .toArray()
    .map((row) => courseRow.parse(row))
  if (courses.length === 0) return { plan: null, guestsArrive, doneAt: {}, cookingStartedAt }
  const rows = sql
    .exec('SELECT * FROM steps ORDER BY position')
    .toArray()
    .map((row) => stepRow.parse(row))
  // A plan saved with no areas gets the usual four, so its chart still has lanes.
  const storedAreas = sql
    .exec('SELECT id, name FROM areas ORDER BY position')
    .toArray()
    .map((row) => areaRow.parse(row))
    .map((row) => ({ ...row, temp: '' }))
  const plan = planSchema.parse({
    meta: { deliveryTime: guestsArrive ?? '00:00' },
    courses: courses.map((row) => ({ id: row.id, name: row.name, time: row.time, serveStep: row.serve_step })),
    areas: storedAreas.length > 0 ? storedAreas : AREAS,
    dishes: sql
      .exec('SELECT id, name FROM dishes')
      .toArray()
      .map((row) => dishRow.parse(row)),
    steps: rows.map((row) => ({
      id: row.id,
      dish: row.dish,
      label: row.label,
      area: row.area,
      anchor: row.anchor,
      offsetMin: row.offset_min,
      workMin: row.work_min,
      kind: row.kind,
      flex: row.flex,
      ingredients: [],
      actions: JSON.parse(row.actions),
      after: JSON.parse(row.after),
      then: row.then_json === null ? undefined : JSON.parse(row.then_json),
    })),
  })
  const doneAt = Object.fromEntries(rows.flatMap((row) => (row.done_at === null ? [] : [[row.id, row.done_at]])))
  return { plan, guestsArrive, doneAt, cookingStartedAt }
}

/** Replaces the stored plan with this one, all or nothing. */
export function saveView(storage: DurableObjectStorage, view: PlanView): void {
  const sql = storage.sql
  storage.transactionSync(() => {
    for (const table of ['meal', 'courses', 'areas', 'dishes', 'steps']) sql.exec(`DELETE FROM ${table}`)
    if (view.guestsArrive !== null) sql.exec('INSERT INTO meal (key, value) VALUES (?, ?)', 'guests_arrive', view.guestsArrive)
    if (view.cookingStartedAt !== null) {
      sql.exec('INSERT INTO meal (key, value) VALUES (?, ?)', 'cooking_started_at', String(view.cookingStartedAt))
    }
    if (!view.plan) return
    view.plan.courses.forEach((course, position) => {
      sql.exec(
        'INSERT INTO courses (id, position, name, time, serve_step) VALUES (?, ?, ?, ?, ?)',
        course.id,
        position,
        course.name,
        course.time,
        course.serveStep,
      )
    })
    view.plan.areas.forEach((area, position) => {
      sql.exec('INSERT INTO areas (id, position, name) VALUES (?, ?, ?)', area.id, position, area.name)
    })
    for (const dish of view.plan.dishes) sql.exec('INSERT INTO dishes (id, name) VALUES (?, ?)', dish.id, dish.name)
    view.plan.steps.forEach((step, position) => {
      sql.exec(
        'INSERT INTO steps (id, position, dish, label, area, anchor, offset_min, work_min, kind, flex, actions, after, then_json, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        step.id,
        position,
        step.dish,
        step.label,
        step.area,
        step.anchor,
        step.offsetMin,
        step.workMin,
        step.kind,
        step.flex,
        JSON.stringify(step.actions),
        JSON.stringify(step.after),
        step.then ? JSON.stringify(step.then) : null,
        view.doneAt[step.id] ?? null,
      )
    })
  })
}
