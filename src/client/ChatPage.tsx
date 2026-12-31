import { useAgentChat } from '@cloudflare/ai-chat/react'
import { useAgent } from 'agents/react'
import { useState } from 'react'
import type { PlannerAgent } from '../server/agent'
import { EMPTY_VIEW, type PlanView } from '../shared/plan'
import { Chart } from './Chart'
import { Chat } from './Chat'
import { readNow, useClock } from './clock'
import { DemoClock } from './DemoClock'
import { latestReply, type ShownMessage } from './replyText'

type Tab = { name: 'chat' } | { name: 'plan'; seen: ShownMessage | null }

export function ChatPage({ id }: { id: string }) {
  const clock = useClock()
  const agent = useAgent<PlannerAgent, PlanView>({ agent: 'PlannerAgent', name: id })
  const { messages, sendMessage, status, error, isStreaming } = useAgentChat({ agent, body: () => ({ now: readNow() }) })
  const [tab, setTab] = useState<Tab>({ name: 'chat' })
  const [pressFailed, setPressFailed] = useState(false)

  const view = agent.state ?? EMPTY_VIEW
  const hasPlan = view.plan !== null
  const reply = latestReply(messages)
  const isNew = tab.name === 'plan' && reply !== null && (reply.id !== tab.seen?.id || reply.text !== tab.seen.text)

  const press = (call: () => Promise<unknown>) => {
    setPressFailed(false)
    call().catch(() => setPressFailed(true))
  }

  return (
    <div className="app" data-stage={hasPlan ? 'plan' : 'intro'} data-tab={tab.name}>
      <header className="top">
        <DemoClock now={clock.now} isDemo={clock.isDemo} onSet={clock.setDemoTime} onRealTime={clock.goRealTime} />
      </header>
      {hasPlan && (
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab.name === 'chat'} onClick={() => setTab({ name: 'chat' })}>
            Chat
          </button>
          <button type="button" role="tab" aria-selected={tab.name === 'plan'} onClick={() => setTab({ name: 'plan', seen: reply })}>
            Plan
          </button>
        </div>
      )}
      <main className="panes">
        <div className="pane chatpane">
          <Chat
            messages={messages}
            now={clock.now}
            busy={status === 'submitted' || isStreaming}
            hasError={error !== undefined || pressFailed}
            hasPlan={hasPlan}
            onSend={(text) => {
              setPressFailed(false)
              sendMessage({ text })
            }}
          />
        </div>
        {hasPlan && (
          <div className="pane planpane">
            <Chart
              view={view}
              now={clock.now}
              onStart={() => press(() => agent.stub.startCooking(readNow()))}
              onDone={(stepId) => press(() => agent.stub.pressDone(stepId, readNow()))}
              onMoreTime={(stepId, part) => press(() => agent.stub.pressMoreTime(stepId, readNow(), part))}
            />
          </div>
        )}
      </main>
      {isNew && (
        <div className="toast" role="status">
          <button type="button" onClick={() => setTab({ name: 'chat' })}>
            <span className="toasttext">{reply.text}</span>
            <strong>Open chat</strong>
          </button>
        </div>
      )}
    </div>
  )
}
