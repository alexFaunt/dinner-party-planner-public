import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod'
import { ChatPage } from './ChatPage'
import { Landing } from './Landing'
import './styles.css'

const newChat = z.object({ id: z.string() })

async function createChat(): Promise<string> {
  const response = await fetch('/api/chats', { method: 'POST' })
  return newChat.parse(await response.json()).id
}

const chatId = /^\/c\/([^/]+)\/?$/.exec(window.location.pathname)?.[1]

const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <StrictMode>
      {chatId ? (
        <Suspense fallback={<p className="loading">Opening your chat…</p>}>
          <ChatPage id={chatId} />
        </Suspense>
      ) : (
        <Landing createChat={createChat} />
      )}
    </StrictMode>,
  )
