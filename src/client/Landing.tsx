import { useActionState, useEffect, useState } from 'react'

type Props = { createChat: () => Promise<string>; goTo?: (path: string) => void }

const START = 9 * 60
const SPAN = 360
const at = (hours: number, minutes: number) => hours * 60 + minutes
const percent = (minutes: number) => `${((minutes / SPAN) * 100).toFixed(2)}%`

/** start, end, colour, true when the food cooks by itself, true when the example chat moves it. */
type SampleBar = [number, number, number, boolean?, boolean?]

const LANES: { name: string; rows: { id: string; bars: SampleBar[] }[] }[] = [
  {
    name: 'Oven',
    rows: [
      {
        id: 'chicken',
        bars: [
          [at(11, 45), at(11, 50), 1],
          [at(11, 50), at(13, 20), 1, true],
        ],
      },
      {
        id: 'potatoes',
        bars: [
          [at(12, 47), at(12, 53), 2, false, true],
          [at(12, 53), at(13, 55), 2, true, true],
        ],
      },
    ],
  },
  {
    name: 'Hob',
    rows: [
      {
        id: 'hob',
        bars: [
          [at(10, 10), at(10, 20), 3],
          [at(10, 20), at(10, 45), 3, true],
          [at(12, 30), at(12, 45), 2],
          [at(12, 50), at(13, 0), 3],
          [at(13, 30), at(13, 40), 4],
          [at(13, 42), at(13, 50), 5],
        ],
      },
    ],
  },
  {
    name: 'Counter',
    rows: [
      {
        id: 'counter',
        bars: [
          [at(9, 30), at(9, 45), 6],
          [at(9, 50), at(10, 5), 3],
          [at(10, 45), at(10, 50), 3],
          [at(11, 0), at(11, 10), 1],
          [at(11, 15), at(11, 30), 2],
          [at(13, 0), at(13, 5), 3],
          [at(13, 20), at(13, 25), 1],
          [at(13, 50), at(13, 58), 1],
          [at(14, 0), at(14, 5), 2],
        ],
      },
    ],
  },
]

const ASK = 'The turkey needs 10 more minutes'
const REPLY = 'OK, I have adjusted the plan. The potatoes go in 10 minutes later.'

type Talk = { typed: number; me: boolean; typing: boolean; bot: boolean; moved: boolean }

const BLANK: Talk = { typed: 0, me: false, typing: false, bot: false, moved: false }
const TYPED: Talk = { typed: ASK.length, me: true, typing: false, bot: false, moved: false }
const ANSWERED: Talk = { ...TYPED, bot: true, moved: true }

/** Each frame waits, then shows. */
const FRAMES: { wait: number; talk: Talk }[] = [
  { wait: 900, talk: { ...BLANK, me: true, typing: true } },
  ...Array.from({ length: ASK.length }, (_, index) => ({ wait: 55, talk: { ...BLANK, typed: index + 1, me: true, typing: true } })),
  { wait: 0, talk: TYPED },
  { wait: 700, talk: ANSWERED },
  { wait: 5200, talk: { ...ANSWERED, me: false, bot: false } },
  { wait: 500, talk: BLANK },
]

const prefersStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

function useExampleChat(): Talk {
  const [still] = useState(prefersStill)
  const [frame, setFrame] = useState(-1)
  useEffect(() => {
    if (still) return
    const next = (frame + 1) % FRAMES.length
    const timer = setTimeout(() => setFrame(next), FRAMES[next]?.wait)
    return () => clearTimeout(timer)
  }, [still, frame])
  return still ? ANSWERED : (FRAMES[frame]?.talk ?? BLANK)
}

function SampleChart({ moved }: { moved: boolean }) {
  return (
    <div className="mini" role="img" aria-label="Sample cooking chart">
      <div className="after" />
      {LANES.map((lane) => (
        <div key={lane.name}>
          <div className="lab">{lane.name}</div>
          {lane.rows.map((row) => (
            <div className="row" key={row.id}>
              {row.bars.map(([from, to, colour, alone, moves]) => (
                <div
                  key={from}
                  className={`b c${colour}${alone ? ' p' : ''}`}
                  style={{ left: percent(from - START + (moves && moved ? 10 : 0)), width: percent(to - from) }}
                />
              ))}
            </div>
          ))}
        </div>
      ))}
      <div className="mk early" style={{ left: percent(at(12, 30) - START) }}>
        <span>12:30 guests arrive</span>
      </div>
      <div className="mk" style={{ left: percent(at(14, 0) - START) }}>
        <span>14:00 main</span>
      </div>
      <div className="nowl" />
    </div>
  )
}

export function Landing({ createChat, goTo = (path) => window.location.assign(path) }: Props) {
  const talk = useExampleChat()
  const [failed, start, starting] = useActionState(async () => {
    try {
      goTo(`/c/${await createChat()}`)
      return false
    } catch {
      return true
    }
  }, false)

  return (
    <div className="landing">
      <main>
        <section className="hero">
          <div>
            <h1>
              Cook for a crowd. <em>Sit down with them.</em>
            </h1>
            <p className="sub">
              Our AI turns your recipes into a step-by-step plan for the day, so you spend as much time as you can with your guests. When
              something changes, tell it, and the plan changes with you.
            </p>
            <form action={start}>
              <button type="submit" className="cta" disabled={starting}>
                Start chat
              </button>
            </form>
            {failed && (
              <p className="error" role="alert">
                Could not start a chat. Try again.
              </p>
            )}
          </div>
          <div className="demo">
            <div className="card-chart">
              <SampleChart moved={talk.moved} />
              <div className="cap">
                <span>Example: Christmas lunch for six</span>
                <b>Shaded: guests are here</b>
              </div>
            </div>
            <section className="talk" aria-label="Example chat">
              <div className={`bubble me${talk.me ? ' on' : ''}${talk.typing ? ' caret' : ''}`}>{ASK.slice(0, talk.typed)}</div>
              <div className={`bubble bot${talk.bot ? ' on' : ''}`}>{REPLY}</div>
            </section>
          </div>
        </section>
        <section className="how">
          <div>
            <span className="n">Step 1</span>
            <h3>Share your recipes</h3>
            <p>Any recipes, as text. Tell the chat when each course should be served and when guests arrive.</p>
          </div>
          <div>
            <span className="n">Step 2</span>
            <h3>Get one chart</h3>
            <p>Every recipe is broken into steps and lined up by oven, hob, counter and fridge, so you can see what happens when.</p>
          </div>
          <div>
            <span className="n">Step 3</span>
            <h3>Cook along</h3>
            <p>Press start. The step you should be doing opens up. Say "the turkey needs longer" and the plan moves.</p>
          </div>
        </section>
      </main>
      <footer className="fine">For demonstration purposes only, not to be deployed.</footer>
    </div>
  )
}
