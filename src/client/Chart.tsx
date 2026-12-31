import { useReducer, useRef } from 'react'
import { formatClock, type PlanView } from '../shared/plan'
import { buildChart, CARD_WIDTH, type ChartBar } from './chartModel'

type Props = {
  view: PlanView
  now: number
  onStart: () => void
  onDone: (stepId: string) => void
  onMoreTime: (stepId: string, part: 'work' | 'then') => void
}

type Shown = { zoom: number; picked: string | null; closed: string[] }
type Action = { type: 'zoom'; by: number } | { type: 'toggle'; bar: ChartBar }

function reduce(state: Shown, action: Action): Shown {
  if (action.type === 'zoom') return { ...state, zoom: Math.min(2, Math.max(0.6, state.zoom + action.by)) }
  const { key, open, underNow } = action.bar
  const closed = state.closed.filter((other) => other !== key)
  if (!open) return { ...state, picked: key, closed }
  // Only a bar that would open by itself needs to be remembered as shut.
  return { ...state, picked: state.picked === key ? null : state.picked, closed: underNow ? [...closed, key] : closed }
}

type CardProps = Pick<Props, 'now' | 'onDone' | 'onMoreTime'> & { bar: ChartBar; cooking: boolean }

function Card({ bar, now, cooking, onDone, onMoreTime }: CardProps) {
  const late = bar.state === 'late' ? Math.floor(now - bar.to) : 0
  return (
    <section
      className={`card ${bar.state} c${bar.colour}`}
      aria-label={`${bar.label} details`}
      style={{ marginLeft: bar.cardX, width: CARD_WIDTH }}
    >
      <div className="ctop">
        <b>{bar.dishName}</b>
        <span>
          {formatClock(bar.from)}–{formatClock(bar.to)}
          {late > 0 && <span className="latetag"> {late} min late</span>}
        </span>
      </div>
      <h3>{bar.label}</h3>
      {bar.part === 'work' ? (
        <ol>
          {bar.actions.map((action) => (
            <li key={action}>{action}</li>
          ))}
        </ol>
      ) : (
        <p>Hands off.{bar.untilLabel ? ` Runs until: ${bar.untilLabel}.` : ''}</p>
      )}
      {cooking && bar.state !== 'done' && (
        <div className="btns">
          {bar.part === 'work' && (
            <button type="button" className="ok" onClick={() => onDone(bar.stepId)}>
              Done
            </button>
          )}
          <button type="button" onClick={() => onMoreTime(bar.stepId, bar.part)}>
            Need more time
          </button>
        </div>
      )}
    </section>
  )
}

/** Scrolls so "now" is in the middle, or further left when a card would not fit beside it. */
function centre(box: HTMLElement, x: number) {
  const visible = box.clientWidth - (box.querySelector<HTMLElement>('.lname')?.offsetWidth ?? 0)
  box.scrollLeft = x - Math.min(visible / 2, Math.max(68, visible - CARD_WIDTH - 10))
}

function centreOnMount(line: HTMLDivElement | null) {
  const box = line?.closest<HTMLElement>('.scroller')
  if (!line || !box) return
  if (box.clientWidth > 0) return centre(box, line.offsetLeft)
  if (!window.ResizeObserver) return
  // The chart is hidden behind the Chat tab on a phone, so wait until it shows.
  const watcher = new ResizeObserver(() => {
    if (box.clientWidth === 0) return
    centre(box, line.offsetLeft)
    watcher.disconnect()
  })
  watcher.observe(box)
  return () => watcher.disconnect()
}

export function Chart({ view, now, onStart, onDone, onMoreTime }: Props) {
  const [shown, dispatch] = useReducer(reduce, { zoom: 1, picked: null, closed: [] })
  const scroller = useRef<HTMLDivElement>(null)
  const model = buildChart(view, now, shown)
  const startedAt = view.cookingStartedAt
  if (!model) return null

  const nowX = (now - model.start) * model.pxPerMin
  const jump = () => {
    if (scroller.current) centre(scroller.current, nowX)
  }

  return (
    <div className="chart">
      <div className="planhead">
        <h2>Your plan</h2>
        <button type="button" aria-label="Zoom out" onClick={() => dispatch({ type: 'zoom', by: -0.2 })}>
          −
        </button>
        <button type="button" aria-label="Zoom in" onClick={() => dispatch({ type: 'zoom', by: 0.2 })}>
          +
        </button>
        <button type="button" onClick={jump}>
          Jump to now
        </button>
        {startedAt === null ? (
          <button type="button" className="go" onClick={onStart}>
            Start cooking
          </button>
        ) : (
          <span className="since">Cooking since {formatClock(startedAt)}</span>
        )}
      </div>
      <div className="scroller" ref={scroller}>
        <div className="ga">
          <div className="lane axis">
            <div className="lname" />
            <div className="track" style={{ width: model.width }}>
              {model.ticks.map((tick) => (
                <span key={tick.time} className="tick" style={{ left: tick.x }}>
                  {formatClock(tick.time)}
                </span>
              ))}
            </div>
          </div>
          {model.lanes.map((lane) => (
            <section key={lane.id} className="lane" aria-label={lane.name}>
              <div className="lname">{lane.name}</div>
              <div className="track" style={{ width: model.width, backgroundSize: `${30 * model.pxPerMin}px 100%` }}>
                {lane.rows.map((row) => (
                  <div className="row" key={row[0]?.key}>
                    {row.map((bar) => (
                      <button
                        type="button"
                        key={bar.key}
                        className={`bar ${bar.part} ${bar.state} c${bar.colour}`}
                        style={{ left: bar.x, width: bar.width }}
                        aria-label={bar.label}
                        aria-expanded={bar.open}
                        data-state={bar.state}
                        onClick={() => dispatch({ type: 'toggle', bar })}
                      >
                        <span>{bar.label}</span>
                      </button>
                    ))}
                    {row
                      .filter((bar) => bar.open)
                      .map((bar) => (
                        <Card key={bar.key} bar={bar} now={now} cooking={startedAt !== null} onDone={onDone} onMoreTime={onMoreTime} />
                      ))}
                  </div>
                ))}
              </div>
            </section>
          ))}
          <div className="overlay" style={{ width: model.width }}>
            {model.markers.map((marker) => (
              <div key={marker.key} className={marker.late ? 'mark late' : 'mark'} style={{ left: marker.x }}>
                <span className={`level${marker.level}`}>{marker.label}</span>
              </div>
            ))}
            {model.nowX !== null && (
              <div
                className="nowline"
                role="note"
                aria-label="Now"
                style={{ left: model.nowX }}
                ref={startedAt === null ? undefined : centreOnMount}
              >
                <span>{formatClock(now)}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
