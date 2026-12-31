import type { UIMessage } from 'ai'
import { useState } from 'react'
import { formatClock } from '../shared/plan'
import { SAMPLE_ANSWER } from '../shared/sample'
import { shownMessage } from './replyText'

type Props = {
  messages: UIMessage[]
  now: number
  busy: boolean
  hasError: boolean
  hasPlan: boolean
  onSend: (text: string) => void
}

export function Chat({ messages, now, busy, hasError, hasPlan, onSend }: Props) {
  const [draft, setDraft] = useState('')
  const canSend = draft.trim() !== '' && !busy

  const send = () => {
    if (!canSend) return
    onSend(draft.trim())
    setDraft('')
  }

  return (
    <div className="chat">
      {/* A reversed column keeps the newest message in view. */}
      <div className="msgs">
        <div className="msglist" role="log" aria-label="Chat messages">
          {messages.map((message) => {
            const shown = shownMessage(message)
            const mine = message.role === 'user'
            return (
              shown && (
                <article key={shown.id} className={mine ? 'msg me' : 'msg bot'} aria-label={mine ? 'You' : 'Assistant'}>
                  {shown.text}
                </article>
              )
            )
          })}
          {busy && (
            <p className="thinking" role="status">
              Thinking…
            </p>
          )}
        </div>
      </div>
      {hasError && (
        <p className="error" role="alert">
          The model could not answer. The daily allowance or the spend cap may be used up. Try again later.
        </p>
      )}
      {!hasPlan && (
        <button type="button" className="sample" onClick={() => setDraft(SAMPLE_ANSWER)}>
          Use sample recipes
        </button>
      )}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        <textarea
          aria-label="Message"
          placeholder="Type a message"
          rows={2}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            send()
          }}
        />
        <span className="clockchip" title="Your message is sent with this time">
          {formatClock(now)}
        </span>
        <button type="submit" className="send" disabled={!canSend}>
          Send
        </button>
      </form>
    </div>
  )
}
