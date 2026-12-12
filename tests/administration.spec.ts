import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { defaultFormats, tacticalDefaults } from '@maze-duel/core'
import type { Account, SpectatorView, TournamentView } from '@maze-duel/core'

test.use({ baseURL: 'http://127.0.0.1:4180', actionTimeout: 12_000 })

async function body<T>(req: APIRequestContext, method: string, path: string, data?: unknown) {
  const response = await req.fetch(path, { method, data, maxRetries: 2 })
  await expect(response).toBeOK()
  return await response.json() as T
}

async function act(page: Page, kind: string, reason: string) {
  await page.getByLabel('Thao tác').selectOption(kind)
  await page.getByLabel('Lý do', { exact: true }).fill(reason)
  await page.getByRole('button', { name: /^Áp dụng/ }).click()
  await expect(page.getByText('Đã lưu thao tác.')).toBeVisible()
}

test('điều hành trận, khán giả trễ, xử lý hòa, audit, replay và CSV', async ({ page: organizer, browser, baseURL }) => {
  test.setTimeout(90_000)
  const [blueContext, orangeContext, watchContext, guestContext] = await Promise.all(
    Array.from({ length: 4 }, () => browser.newContext({ baseURL })),
  )
  try {
    const password = process.env.MAZE_E2E_PASSWORD!
    const [blue, orange, audience] = await Promise.all([blueContext.newPage(), orangeContext.newPage(), watchContext.newPage()])
    await body(organizer.request, 'POST', '/api/auth/login', { email: 'organizer@maze.test', password })
    const { id } = await body<{ id: string }>(organizer.request, 'POST', '/api/organizer/tournaments', {
      title: 'Giải kiểm thử điều hành', difficulty: 'easy', mode: 'fog', maxDraws: 1,
      formats: { ...defaultFormats, final: 1 },
    })
    const path = `/api/organizer/tournaments/${id}`
    const settings = {
      title: 'Giải kiểm thử điều hành', difficulty: 'easy', mode: 'fog', reason: 'Thiết lập thời gian sân thử',
      operations: { roundSeconds: 10, spectatorEnabled: true, spectatorDelay: 5, tactics: tacticalDefaults, stageModes: {} },
    }
    await body(organizer.request, 'PATCH', path + '/settings', settings)
    for (const [player, index] of [blue, orange, audience].map((page, i) => [page, i] as const)) {
      const account = await body<Account>(player.request, 'POST', '/api/auth/register', {
        email: `phase5-${index}-${id.slice(0, 8)}@maze.test`, password, name: ['Mai điều hành', 'An điều hành', 'Khán giả thử'][index],
      })
      if (index < 2) {
        await body(player.request, 'POST', `/api/tournaments/${id}/register`)
        await body(organizer.request, 'PATCH', path + '/registrations/' + account.id, { status: 'approved', seed: index + 1 })
      }
    }
    await body(organizer.request, 'POST', path + '/draw')
    const event = await body<TournamentView>(organizer.request, 'GET', `/api/tournaments/${id}`)
    const match = event.matches[0].matchId
    const route = `/api/matches/${match}/watch`
    const control = `/api/organizer/matches/${match}/control`
    const replays = `/api/organizer/matches/${match}/replays`
    for (const suffix of ['/operations', '/audit', '/results.csv']) {
      expect((await blue.request.get(path + suffix)).status()).toBe(403)
      expect((await guestContext.request.get(path + suffix)).status()).toBe(401)
    }
    expect((await audience.request.post(control, { data: { kind: 'pause', reason: 'Không có quyền', requestId: randomUUID() } })).status()).toBe(403)
    expect((await audience.request.get(replays)).status()).toBe(403)
    expect((await blue.request.get(route)).status()).toBe(403)
    expect((await guestContext.request.get(route)).status()).toBe(401)

    await organizer.goto(`/#/dieu-hanh?giai=${id}`)
    await audience.goto(`/#/khan-gia?tran=${match}&giai=${id}`)
    for (const player of [blue, orange]) await player.goto(`/#/thi-dau?tran=${match}&giai=${id}`)
    await expect(audience.getByText('Trễ 5 giây')).toBeVisible()
    await expect(audience.getByTestId('maze')).toHaveCount(0)
    for (const player of [blue, orange]) await player.getByRole('button', { name: 'Sẵn sàng', exact: true }).click()
    await expect(blue.locator('[data-phase]')).toHaveAttribute('data-phase', 'PLAYING')
    await act(organizer, 'pause', 'Kiểm tra dây kết nối')
    for (const player of [blue, orange]) {
      await expect(player.getByRole('heading', { name: 'Ban tổ chức đã tạm dừng' })).toBeVisible()
    }
    const early = await body<SpectatorView>(audience.request, 'GET', route)
    if (early.broadcast) expect(early.broadcast.frame.at).toBeLessThanOrEqual(Date.now() - 5000 + 100)
    await expect(audience.locator('[data-broadcast-phase]')).toHaveAttribute('data-broadcast-phase', 'PAUSED', { timeout: 9500 })
    await expect(audience.getByTestId('maze')).toBeVisible()
    await act(organizer, 'resume', 'Đã ổn định đường truyền')
    await expect(blue.getByRole('heading', { name: 'Trận chờ xử lý' })).toBeVisible({ timeout: 16000 })
    await act(organizer, 'extend', 'Cho phép thêm một ván phụ')
    await act(organizer, 'award', 'Xử lý vắng mặt theo biên bản')
    await expect(blue.getByRole('heading', { name: 'Bạn thắng trận!' })).toBeVisible()

    await organizer.getByRole('button', { name: 'Nhật ký audit' }).click()
    const log = organizer.locator('.audit-row').filter({ hasText: 'Chốt người thắng' })
    await log.locator('summary').click()
    await expect(log.getByText('Xử lý vắng mặt theo biên bản')).toBeVisible()
    await expect(log.getByText('Trước', { exact: true })).toBeVisible()
    await expect(log.getByText('Sau', { exact: true })).toBeVisible()
    const csv = await organizer.request.get(path + '/results.csv')
    await expect(csv).toBeOK()
    expect(csv.headers()['content-disposition']).toMatch(/attachment;.*\.csv/)
    expect((await csv.text())).toContain('"Trao giải"')

    await organizer.getByRole('button', { name: 'Trận đấu' }).click()
    await organizer.getByRole('link', { name: /Phát lại/ }).click()
    await expect(organizer.getByRole('button', { name: 'Phát', exact: true })).toBeVisible()
    const range = organizer.getByRole('slider', { name: 'Vị trí phát lại' })
    await range.press('End')
    await expect(organizer.locator('[data-broadcast-phase]')).toHaveAttribute('data-broadcast-phase', 'ROUND_END')
    await organizer.getByRole('button', { name: 'Phát', exact: true }).click()
    await expect(organizer.locator('[data-broadcast-phase]')).toHaveAttribute('data-broadcast-phase', 'COUNTDOWN')
    const traceLink = await organizer.getByRole('link', { name: 'Dữ liệu replay' }).getAttribute('href')
    expect((await audience.request.get(traceLink!)).status()).toBe(403)
    const trace = await body<{ algorithm: string; seed: number }>(organizer.request, 'GET', traceLink!)
    expect(trace.algorithm).toBe('maze-duel-grid-v1')
    expect(typeof trace.seed).toBe('number')

    await body(organizer.request, 'PATCH', path + '/settings', {
      ...settings, reason: 'Tắt chế độ máy chiếu', operations: { ...settings.operations, spectatorEnabled: false },
    })
    await expect(audience.getByRole('alert')).toHaveText('Giải đã tắt chế độ khán giả.')
    await expect(audience.getByTestId('maze')).toHaveCount(0)
  } finally {
    await Promise.all([blueContext.close(), orangeContext.close(), watchContext.close(), guestContext.close()])
  }
})
