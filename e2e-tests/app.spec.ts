import { expect, type Page, test } from '@playwright/test'
import fixture from '../src/server/fixtures/recorded.json' with { type: 'json' }
import { OPENING_MESSAGE } from '../src/server/prompt'
import { formatClock } from '../src/shared/plan'
import { SAMPLE_EDIT } from '../src/shared/sample'

const { script } = fixture
const LAST_BAR = 'Serve the chocolate pots'

async function openNewChat(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start chat' }).click()
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
}

async function send(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Message' }).fill(text)
  await page.getByRole('button', { name: 'Send' }).click()
}

/** Starts a chat and sends the sample recipes, which the replay model turns into a plan. */
async function openChatWithPlan(page: Page): Promise<void> {
  await openNewChat(page)
  await page.getByRole('button', { name: 'Use sample recipes' }).click()
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByRole('button', { name: LAST_BAR, exact: true })).toBeVisible()
}

async function setClock(page: Page, minutes: number): Promise<void> {
  await page.getByLabel('Demo time').fill(formatClock(minutes))
}

async function startCooking(page: Page): Promise<void> {
  await setClock(page, script.startAt)
  await page.getByRole('button', { name: 'Start cooking' }).click()
  await expect(page.getByText(`Cooking since ${formatClock(script.startAt)}`)).toBeVisible()
}

/** Opens a step's card and presses one of its buttons at the given time. */
async function pressOnStep(page: Page, press: { label: string; at: number }, button: 'Done' | 'Need more time'): Promise<void> {
  await setClock(page, press.at)
  const card = page.getByRole('region', { name: `${press.label} details` })
  if (!(await card.isVisible())) await page.getByRole('button', { name: press.label, exact: true }).click()
  await card.getByRole('button', { name: button, exact: true }).click()
}

const lastMessage = (page: Page) => page.getByRole('log', { name: 'Chat messages' }).getByRole('article').last()

test('the landing page starts a new chat with its own long address', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('For demonstration purposes only, not to be deployed.')).toBeVisible()
  await openNewChat(page)
  const [, folder, id] = new URL(page.url()).pathname.split('/')
  expect(folder).toBe('c')
  expect(id?.length).toBe(64)
})

test('a new chat shows the three opening questions', async ({ page }) => {
  await openNewChat(page)
  await expect(page.getByRole('article', { name: 'Assistant' })).toHaveText(OPENING_MESSAGE)
  await expect(page.getByRole('region', { name: 'Oven' })).toHaveCount(0)
})

test('the plan appears as a chart and the chat moves to the left', async ({ page }) => {
  await openNewChat(page)
  const chat = page.getByRole('log', { name: 'Chat messages' })
  const widthAlone = (await chat.boundingBox())?.width ?? 0
  await page.getByRole('button', { name: 'Use sample recipes' }).click()
  await page.getByRole('button', { name: 'Send' }).click()
  for (const lane of ['Oven', 'Hob', 'Counter', 'Fridge']) await expect(page.getByRole('region', { name: lane })).toBeVisible()
  await expect(page.getByText('Guests arrive 12:30')).toBeVisible()
  // The saved reply ends with a tool call written as text, which the chat must not show.
  await expect(lastMessage(page)).toHaveText('Updated the plan.')
  const chatBox = await chat.boundingBox()
  const ovenBox = await page.getByRole('region', { name: 'Oven' }).boundingBox()
  expect((chatBox?.width ?? 0) < widthAlone).toBe(true)
  expect((chatBox?.x ?? 0) + (chatBox?.width ?? 0) <= (ovenBox?.x ?? 0)).toBe(true)
})

test('an edit by chat changes the chart', async ({ page }) => {
  await openChatWithPlan(page)
  const roasting = page.getByRole('button', { name: 'Roast chicken', exact: true })
  const before = await roasting.boundingBox()
  await send(page, SAMPLE_EDIT)
  await expect(lastMessage(page)).toHaveText(
    'The chicken now roasts for 110 minutes. I have moved it into the oven 20 minutes earlier, so the main course is still at 14:00.',
  )
  const after = await roasting.boundingBox()
  expect(Math.round(((after?.width ?? 0) / (before?.width ?? 1)) * 90)).toBe(110)
})

test('Start cooking uses the time on the page clock, which is also shown beside Send', async ({ page }) => {
  await openChatWithPlan(page)
  await startCooking(page)
  await expect(lastMessage(page)).toHaveText(`Cooking started at ${formatClock(script.startAt)}.`)
  await expect(page.getByRole('button', { name: 'Start cooking' })).toHaveCount(0)
  await expect(page.getByTitle('Your message is sent with this time')).toHaveText(formatClock(script.startAt))
})

test('the step under the now line opens by itself once cooking has started', async ({ page }) => {
  await openChatWithPlan(page)
  await send(page, SAMPLE_EDIT)
  await startCooking(page)
  await setClock(page, script.onTime.at - 5)
  await expect(page.getByRole('note', { name: 'Now' })).toHaveText(formatClock(script.onTime.at - 5))
  await expect(page.getByRole('region', { name: `${script.onTime.label} details` })).toBeVisible()
})

test('a Done that is on time is saved with a note and no model reply', async ({ page }) => {
  await openChatWithPlan(page)
  await send(page, SAMPLE_EDIT)
  await startCooking(page)
  await pressOnStep(page, script.onTime, 'Done')
  await expect(lastMessage(page)).toHaveText('Saved. The plan is unchanged.')
  await expect(page.getByRole('article', { name: 'You' }).last()).toHaveText(
    `${script.onTime.label} · done at ${formatClock(script.onTime.at)}`,
  )
})

test('a Done that is late gets a reply from the model', async ({ page }) => {
  await openChatWithPlan(page)
  await send(page, SAMPLE_EDIT)
  await startCooking(page)
  await pressOnStep(page, script.late, 'Done')
  await expect(page.getByRole('article', { name: 'You' }).last()).toHaveText(
    `${script.late.label} · done at ${formatClock(script.late.at)}`,
  )
  await expect(lastMessage(page)).toHaveText(
    'That is 12 minutes behind, but the soup only needs to simmer for 25 minutes and is not blended until 12:30. Nothing needs to change.',
  )
})

test('Need more time gets a reply and the chart moves', async ({ page }) => {
  await openChatWithPlan(page)
  await send(page, SAMPLE_EDIT)
  await startCooking(page)
  await expect(page.getByText('Main 14:00')).toBeVisible()
  await pressOnStep(page, script.moreTime, 'Need more time')
  await expect(lastMessage(page)).toHaveText(
    'I have given the chicken 5 more minutes. It goes in the oven at 11:45, so the main course moves to 14:05.',
  )
  await expect(page.getByText('Main 14:05')).toBeVisible()
})

test('a reload keeps the chat and the plan', async ({ page }) => {
  await openChatWithPlan(page)
  await send(page, SAMPLE_EDIT)
  await expect(page.getByRole('article')).toHaveCount(5)
  await page.reload()
  await expect(page.getByRole('article')).toHaveCount(5)
  await expect(page.getByRole('article', { name: 'Assistant' }).first()).toHaveText(OPENING_MESSAGE)
  await expect(page.getByRole('button', { name: LAST_BAR, exact: true })).toBeVisible()
})

test.describe('at phone width', () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test('Chat and Plan are tabs, and a reply that arrives on Plan shows as a toast', async ({ page }) => {
    await openNewChat(page)
    await page.getByRole('button', { name: 'Use sample recipes' }).click()
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByRole('tab', { name: 'Plan' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Oven' })).toBeHidden()
    await page.getByRole('tab', { name: 'Plan' }).click()
    await expect(page.getByRole('region', { name: 'Oven' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Message' })).toBeHidden()
    await startCooking(page)
    const toast = page.getByRole('status').getByRole('button', { name: /Open chat$/ })
    await expect(toast).toBeVisible()
    await toast.click()
    await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
    await expect(lastMessage(page)).toHaveText(`Cooking started at ${formatClock(script.startAt)}.`)
  })
})
