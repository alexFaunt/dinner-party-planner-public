import { parseClock } from '../shared/engine'
import { AREAS, courseTimes, formatClock, type PlanView, type TimedStep, timeSteps } from '../shared/plan'

export const PX_PER_MIN = 5
export const CARD_WIDTH = 250
const MIN_BAR_WIDTH = 16
const BAR_GAP = 4
const TICK_MIN = 30
const COLOURS = 6

export type BarState = 'done' | 'run' | 'late' | 'todo'

export type ChartBar = {
  key: string
  stepId: string
  part: 'work' | 'then'
  area: string
  dishName: string
  colour: number
  label: string
  actions: string[]
  /** The step that ends a "then" bar. */
  untilLabel: string | null
  from: number
  to: number
  state: BarState
  x: number
  width: number
  open: boolean
  /** Running under the "now" line, so it opens by itself. */
  underNow: boolean
  cardX: number
}

export type Marker = { key: string; label: string; time: number; late: boolean; x: number; level: number }

export type ChartModel = {
  start: number
  end: number
  width: number
  pxPerMin: number
  nowX: number | null
  ticks: { time: number; x: number }[]
  lanes: { id: string; name: string; rows: ChartBar[][] }[]
  markers: Marker[]
}

export type ChartOptions = {
  zoom: number
  /** The bar the cook clicked open. */
  picked: string | null
  /** Bars the cook clicked shut. */
  closed: string[]
}

type RawBar = Omit<ChartBar, 'x' | 'width' | 'open' | 'underNow' | 'cardX'>

function thenState(item: TimedStep, end: number, view: PlanView, now: number): BarState {
  const until = item.step.then?.until
  const parentDone = view.doneAt[item.step.id] !== undefined
  if (until ? view.doneAt[until] !== undefined : parentDone && now >= end) return 'done'
  if (parentDone && now <= end) return 'run'
  return view.cookingStartedAt !== null && until && now > end ? 'late' : 'todo'
}

function workState(item: TimedStep, view: PlanView, now: number): BarState {
  if (view.doneAt[item.step.id] !== undefined) return 'done'
  if (view.cookingStartedAt === null || now < item.start) return 'todo'
  return now > item.workEnd ? 'late' : 'run'
}

function barsFor(item: TimedStep, items: TimedStep[], view: PlanView, now: number, colour: number): RawBar[] {
  const { step } = item
  const shared = { stepId: step.id, dishName: item.dishName, colour }
  const work: RawBar = {
    ...shared,
    key: `${step.id}:work`,
    part: 'work',
    area: step.area,
    label: step.label,
    actions: step.actions,
    untilLabel: null,
    from: item.start,
    to: item.workEnd,
    state: workState(item, view, now),
  }
  if (!step.then || item.thenEnd === null) return [work]
  const end = Math.max(item.thenEnd, item.workEnd)
  const until = items.find((other) => other.step.id === step.then?.until)
  const after: RawBar = {
    ...shared,
    key: `${step.id}:then`,
    part: 'then',
    area: step.then.area,
    label: step.then.label,
    actions: [],
    untilLabel: until?.step.label ?? null,
    from: item.workEnd,
    to: end,
    state: thenState(item, end, view, now),
  }
  return [work, after]
}

/** Puts bars that would cover each other on separate rows. */
function stack(bars: ChartBar[]): ChartBar[][] {
  const rows: { bars: ChartBar[]; right: number }[] = []
  for (const bar of bars) {
    const labelWidth = bar.label.length * 7 + 26
    const cardRight = bar.open ? bar.cardX + CARD_WIDTH : 0
    const right = Math.max(bar.x + Math.max(bar.width, labelWidth), cardRight) + BAR_GAP
    const row = rows.find((candidate) => candidate.right <= bar.x)
    if (row) {
      row.bars.push(bar)
      row.right = right
    } else rows.push({ bars: [bar], right })
  }
  return rows.map((row) => row.bars)
}

function markersFor(view: PlanView): Omit<Marker, 'x' | 'level'>[] {
  if (!view.plan) return []
  const courses = courseTimes(view.plan).map((course) => {
    const name = `${course.id.charAt(0).toUpperCase()}${course.id.slice(1)} ${formatClock(course.time)}`
    const late = course.lateBy > 0
    return { key: course.id, label: late ? `${name} · ${course.lateBy} min late` : name, time: course.time, late }
  })
  const guests = view.guestsArrive
  if (!guests || !/^\d{1,2}:\d{2}$/.test(guests)) return courses
  const time = parseClock(guests)
  return [{ key: 'guests', label: `Guests arrive ${formatClock(time)}`, time, late: false }, ...courses]
}

export function buildChart(view: PlanView, now: number, options: ChartOptions): ChartModel | null {
  const { plan } = view
  if (!plan) return null
  const cooking = view.cookingStartedAt !== null
  const items = timeSteps(plan)
  const dishes = plan.dishes.map((dish) => dish.id)
  const raw = items.flatMap((item) => barsFor(item, items, view, now, dishes.indexOf(item.step.dish) % COLOURS))
  const marks = markersFor(view).sort((a, b) => a.time - b.time)

  const times = [...raw.flatMap((bar) => [bar.from, bar.to]), ...marks.map((mark) => mark.time), ...(cooking ? [now] : [])]
  if (times.length === 0) times.push(now)
  const start = Math.floor(Math.min(...times) / TICK_MIN) * TICK_MIN
  const end = Math.ceil(Math.max(...times) / TICK_MIN) * TICK_MIN
  const pxPerMin = PX_PER_MIN * options.zoom
  const toX = (time: number) => (time - start) * pxPerMin

  const bars = raw.map((bar): ChartBar => {
    const x = toX(bar.from)
    const width = Math.max(toX(bar.to) - x, MIN_BAR_WIDTH)
    const underNow = cooking && bar.state === 'run' && bar.from <= now && now <= bar.to
    const open = options.picked === bar.key || (underNow && !options.closed.includes(bar.key))
    // A long running bar keeps its card near the "now" line.
    const cardX = underNow ? Math.min(Math.max(toX(now) - 60, x), Math.max(x, x + width - CARD_WIDTH)) : x
    return { ...bar, x, width, open, underNow, cardX }
  })

  const lanes = AREAS.map((area) => ({
    id: area.id,
    name: area.name,
    rows: stack(bars.filter((bar) => bar.area === area.id).sort((a, b) => a.from - b.from)),
  }))

  let lastRight = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
  const markers = marks.map((mark): Marker => {
    const x = toX(mark.time)
    const level = x >= (lastRight[0] ?? 0) ? 0 : 1
    lastRight = lastRight.map((right, index) => (index === level ? x + mark.label.length * 6.5 + 12 : right))
    return { ...mark, x, level }
  })

  const ticks = Array.from({ length: (end - start) / TICK_MIN + 1 }, (_, index) => {
    const time = start + index * TICK_MIN
    return { time, x: toX(time) }
  })

  const barRight = bars.map((bar) =>
    Math.max(bar.x + Math.max(bar.width, bar.label.length * 7 + 26), bar.open ? bar.cardX + CARD_WIDTH : 0),
  )
  const markRight = markers.map((mark) => mark.x + mark.label.length * 6.5 + 12)
  const width = Math.max(toX(end), ...barRight, ...markRight) + 40

  return { start, end, width, pxPerMin, nowX: now >= start && now <= end ? toX(now) : null, ticks, lanes, markers }
}
