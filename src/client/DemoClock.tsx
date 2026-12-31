import { parseClock } from '../shared/engine'
import { formatClock } from '../shared/plan'

type Props = { now: number; isDemo: boolean; onSet: (minutes: number) => void; onRealTime: () => void }

export function DemoClock({ now, isDemo, onSet, onRealTime }: Props) {
  return (
    <div className={isDemo ? 'democlock on' : 'democlock'}>
      <span>Demo time</span>
      <input
        type="time"
        aria-label="Demo time"
        value={formatClock(now)}
        onChange={(event) => {
          // The value is empty while the time is only part typed.
          if (event.target.value) onSet(parseClock(event.target.value))
        }}
      />
      <button type="button" disabled={!isDemo} onClick={onRealTime}>
        Real time
      </button>
    </div>
  )
}
