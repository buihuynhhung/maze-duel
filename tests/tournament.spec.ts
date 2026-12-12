import { chromium, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { directionNames, gridBeforeExit, neighbor, samePoint, shortestPath } from '@maze-duel/core'
import type { PublicMaze, RoomSnapshot, TournamentView } from '@maze-duel/core'

const arrows = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
const server = 'http://127.0.0.1:4180'
test.use({ baseURL: server, actionTimeout: 12_000 })

async function readEvent(page: Page, id: string) {
  const response = await page.request.get(`${server}/api/tournaments/${id}`, { maxRetries: 2 })
  await expect(response).toBeOK()
  return await response.json() as TournamentView
}

async function register(page: Page, eventPath: string, name: string, email: string, password: string) {
  await page.goto(eventPath)
  await page.getByRole('link', { name: 'Đăng nhập để đăng ký' }).click()
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  await page.getByLabel('Tên hiển thị').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  await page.getByRole('button', { name: 'Đăng ký giải đấu' }).click()
  await expect(page.getByText('Đang chờ duyệt')).toBeVisible()
}

test('tạo giải, đăng ký, duyệt, xếp lịch, chơi BO1 và công bố kết quả chính thức', async ({ page: organizer, browser, baseURL }) => {
  test.setTimeout(80_000)
  const opponentBrowser = await chromium.launch({ channel: process.env.PLAYWRIGHT_PEER_CHANNEL ?? process.env.PLAYWRIGHT_CHANNEL })
  const playerContext = await browser.newContext({ baseURL })
  try {
    const blue = await playerContext.newPage()
    const orange = await opponentBrowser.newPage({ baseURL })
    const password = process.env.MAZE_E2E_PASSWORD!
    const title = 'Cúp kiểm thử Maze Duel'
    await organizer.goto('/#/tai-khoan')
    await organizer.getByLabel('Email').fill('organizer@maze.test')
    await organizer.getByLabel('Mật khẩu').fill(password)
    await organizer.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await organizer.getByText('Tạo giải đấu', { exact: true }).click()
    await organizer.getByLabel('Tên giải đấu').fill(title)
    await organizer.getByLabel('Chung kết', { exact: true }).selectOption('1')
    await organizer.getByRole('button', { name: 'Mở đăng ký' }).click()
    await expect(organizer).toHaveURL(/#\/giai-dau\?giai=[a-f0-9-]+&tab=duyet/)
    await expect(organizer.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const eventId = new URLSearchParams(organizer.url().split('?')[1]).get('giai')!
    const eventPath = `/#/giai-dau?giai=${eventId}`
    await register(blue, eventPath, 'Mai chính thức', `mai-${eventId.slice(0, 8)}@maze.test`, password)
    await register(orange, eventPath, 'An chính thức', `an-${eventId.slice(0, 8)}@maze.test`, password)
    expect((await blue.request.post(`${server}/api/organizer/tournaments/${eventId}/draw`)).status()).toBe(403)
    expect((await playerContext.cookies()).find((cookie) => cookie.name === 'maze_session')?.httpOnly).toBe(true)
    await organizer.reload()
    for (const [i, name] of ['Mai chính thức', 'An chính thức'].entries()) {
      const row = organizer.locator('.roster-row').filter({ hasText: name })
      await row.getByLabel('Hạt giống').fill(String(i + 1))
      await row.getByRole('button', { name: 'Duyệt', exact: true }).click()
      await expect(row.getByText('Đã duyệt')).toBeVisible()
    }
    await organizer.getByRole('button', { name: 'Bốc thăm' }).click()
    await organizer.getByRole('link', { name: 'Lịch thi đấu' }).click()
    await organizer.getByLabel('Giờ thi đấu').fill('2080-09-12T08:00')
    await organizer.getByRole('button', { name: 'Lưu lịch' }).click()
    const scheduled = organizer.getByText(/2080/)
    await expect(scheduled.first()).toBeVisible()
    const event = await readEvent(organizer, eventId)
    const { matchId } = event.matches[0]
    const matchPath = `/#/thi-dau?tran=${matchId}&giai=${eventId}`
    await blue.goto(matchPath)
    await expect(blue.getByRole('alert')).toHaveText('Chưa đến giờ thi đấu.')
    await organizer.getByLabel('Giờ thi đấu').fill('2020-09-12T08:00')
    await organizer.getByRole('button', { name: 'Lưu lịch' }).click()
    await expect(organizer.getByText(/2020/).first()).toBeVisible()
    await organizer.goto(matchPath)
    await expect(organizer.getByRole('alert')).toHaveText('Tài khoản này không được xếp vào trận.')

    let layout: PublicMaze | undefined
    blue.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string' || !payload.startsWith('42["room:snapshot",')) return
      const [, frame] = JSON.parse(payload.slice(2)) as [string, RoomSnapshot]
      if (frame.layout) layout = frame.layout
    }))
    for (const player of [blue, orange]) {
      await player.goto(eventPath)
      await player.getByRole('link', { name: 'Vào trận' }).click()
      await expect(player.getByRole('heading', { name: 'Trận chính thức · BO1' })).toBeVisible()
    }
    for (const player of [blue, orange]) await player.getByRole('button', { name: 'Sẵn sàng', exact: true }).click()
    await expect(blue.locator('[data-phase]')).toHaveAttribute('data-phase', 'PLAYING')
    expect(layout).toBeDefined()
    const maze = layout!
    const locked = gridBeforeExit(maze)
    let position = maze.starts.blue
    for (const target of [...maze.keys.blue, maze.exit]) {
      const path = shortestPath(target === maze.exit ? maze : locked, position, target)
      for (const next of path.slice(1)) {
        const direction = directionNames.find((dir) => samePoint(neighbor(position, dir), next))!
        await blue.keyboard.press(arrows[direction])
        await blue.waitForFunction(
          (xy) => document.querySelector('[data-testid="maze"]')?.getAttribute('data-position') === xy,
          `${next.x},${next.y}`, { polling: 20, timeout: 2500 },
        )
        position = next
      }
    }
    await expect(blue.getByRole('heading', { name: 'Bạn thắng trận!' })).toBeVisible()
    await expect(orange.getByRole('heading', { name: 'Mai chính thức thắng trận!' })).toBeVisible()
    await organizer.goto(`${eventPath}&tab=top-3`)
    await expect(organizer.getByRole('heading', { name: 'Mai chính thức' })).toBeVisible()
    await expect(organizer.getByRole('heading', { name: 'An chính thức' })).toBeVisible()
    await expect(organizer.getByText('Hạng 3', { exact: true })).toHaveCount(0)
    const complete = await readEvent(organizer, eventId)
    expect(complete.status).toBe('complete')
    expect(complete.matches[0]).toMatchObject({ games: 1, score: { blue: 1, orange: 0 }, status: 'complete' })
  } finally {
    await Promise.all([opponentBrowser.close(), playerContext.close()])
  }
})
