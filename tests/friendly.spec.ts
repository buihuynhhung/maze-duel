import { chromium, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { applyFog, cellIndex, directionNames, fogTerrain, gridBeforeExit, manhattan, neighbor, samePoint, shortestPath } from '@maze-duel/core'
import type { Point, PublicMaze, RoomSnapshot, RoundFrame } from '@maze-duel/core'

const keys = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

type Seen = Omit<RoomSnapshot, 'round'> & { round: RoundFrame | null }

/** Records published snapshots and rebuilds the fog from its changes, as the client does. */
function snapshots(page: Page) {
  let latest: Seen | undefined
  let layout: PublicMaze | undefined
  let fog: { version: number; cells: string } | undefined
  let patches = 0
  page.on('websocket', (socket) => {
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string' || !payload.startsWith('42["room:snapshot",')) return
      const [, frame] = JSON.parse(payload.slice(2)) as [string, RoomSnapshot]
      const wire = frame.round?.fog
      if (wire?.cells !== undefined) fog = { version: wire.version, cells: wire.cells }
      else if (wire?.changes && fog && fog.version === wire.from) {
        fog = { version: wire.version, cells: applyFog(fog.cells, wire.changes) }
        patches++
      }
      const round = frame.round && {
        ...frame.round,
        fog: wire && fog && fog.version === wire.version ? { size: wire.size, cells: fog.cells } : undefined,
      }
      latest = { ...frame, round }
      if (frame.layout) layout = frame.layout
    })
  })
  return { latest: () => latest, layout: () => layout, patches: () => patches }
}

async function step(page: Page, from: Point, to: Point) {
  const direction = directionNames.find((value) => samePoint(neighbor(from, value), to))!
  await page.keyboard.press(keys[direction])
  await page.waitForFunction(
    (position) => document.querySelector('[data-testid="maze"]')?.getAttribute('data-position') === position,
    `${to.x},${to.y}`,
    { polling: 20, timeout: 2500 },
  )
}

test('hai trình duyệt độc lập tạo phòng, Ready, đồng bộ, kết nối lại và hoàn thành ván', async ({ page: host, baseURL }) => {
  test.setTimeout(70_000)
  const peerBrowser = await chromium.launch({ channel: process.env.PLAYWRIGHT_PEER_CHANNEL ?? process.env.PLAYWRIGHT_CHANNEL })
  try {
    const peer = await peerBrowser.newPage({ viewport: { width: 1366, height: 768 } })
    const blue = snapshots(host)
    const orange = snapshots(peer)
    const errors: string[] = []
    for (const page of [host, peer]) page.on('pageerror', (error) => errors.push(error.message))

    await host.goto('/')
    await host.getByRole('link', { name: 'Giao hữu', exact: true }).click()
    await host.getByLabel('Tên hiển thị').fill('Mai')
    await host.getByRole('button', { name: 'Tạo phòng mới' }).click()
    const roomCode = host.getByTestId('room-code')
    await expect(roomCode).toHaveText(/^[A-Z2-9]{6}$/)
    const code = await roomCode.innerText()
    const invite = `${baseURL}/#/giao-huu?phong=${code}`
    await expect(host.getByText('Đang chờ đối thủ.', { exact: true })).toBeVisible()
    await peer.goto(invite)
    await expect(peer.getByLabel('Mã phòng')).toHaveValue(code)
    await peer.getByLabel('Tên hiển thị').fill('An')
    await peer.getByRole('button', { name: 'Tham gia phòng' }).click()
    await expect(peer.getByTestId('room-code')).toHaveText(code)

    await host.getByRole('button', { name: 'Sẵn sàng', exact: true }).click()
    await expect(host.getByRole('button', { name: 'Hủy sẵn sàng' })).toBeVisible()
    await expect(host.getByTestId('maze')).toHaveCount(0)
    await peer.getByRole('button', { name: 'Sẵn sàng', exact: true }).click()
    await expect(host.getByRole('status', { name: 'Đếm ngược bắt đầu' })).toBeVisible()
    await expect(peer.getByRole('status', { name: 'Đếm ngược bắt đầu' })).toBeVisible()
    await expect.poll(() => blue.layout()?.size).toBe(15)
    const maze = blue.layout()!
    expect(maze).not.toHaveProperty('seed')
    expect(orange.layout()).toEqual(maze)
    for (const player of [host, peer]) {
      await expect(player.locator('[data-phase]')).toHaveAttribute('data-phase', 'PLAYING')
      await expect(player.getByTestId('maze')).toHaveAttribute('data-renderer', 'ready')
    }

    const locked = gridBeforeExit(maze)
    const blueFirst = shortestPath(locked, maze.starts.blue, maze.keys.blue[0])[1]
    const orangeFirst = shortestPath(locked, maze.starts.orange, maze.keys.orange[0])[1]
    await Promise.all([step(host, maze.starts.blue, blueFirst), step(peer, maze.starts.orange, orangeFirst)])
    await expect.poll(() => orange.latest()?.round?.players.blue?.position).toEqual(blueFirst)
    await expect.poll(() => blue.latest()?.round?.players.orange?.position).toEqual(orangeFirst)

    await peer.goto('about:blank')
    await expect(host.getByRole('heading', { name: 'Đang kết nối lại' })).toBeVisible({ timeout: 12_000 })
    await expect(host.getByText('Đang chờ đối thủ quay lại.')).toBeVisible()
    const timeBefore = await host.getByRole('timer').innerText()
    const tickBefore = blue.latest()?.round?.tick
    await peer.goto(invite)
    await expect(peer.getByRole('status', { name: 'Sắp tiếp tục ván đấu' })).toBeVisible()
    await expect(host.getByRole('timer')).toHaveText(timeBefore)
    expect(blue.latest()?.round?.tick).toBe(tickBefore)
    await expect(host.locator('[data-phase]')).toHaveAttribute('data-phase', 'PLAYING')
    await expect(peer.getByTestId('maze')).toHaveAttribute('data-position', `${orangeFirst.x},${orangeFirst.y}`)

    let position = blueFirst
    const switches = blue.latest()?.round?.field.switches ?? []
    const switchPath = switches.map((control) => shortestPath(locked, position, control))
      .filter((path) => path.length > 0).sort((a, b) => a.length - b.length)[0]
    expect(switchPath).toBeDefined()
    for (const next of switchPath.slice(1)) {
      await step(host, position, next)
      position = next
    }
    await host.keyboard.press('KeyE')
    await expect(host.getByText('Đã đóng cửa chiến thuật trong 5 giây.')).toBeVisible()
    await expect.poll(() => orange.latest()?.round?.field.doors.filter((door) => door.closed).length).toBe(1)
    await expect.poll(() => orange.latest()?.round?.field.doors.filter((door) => door.closed).length, { timeout: 6500 }).toBe(0)

    for (const target of [...maze.keys.blue, maze.exit]) {
      const path = shortestPath(target === maze.exit ? maze : locked, position, target)
      for (const next of path.slice(1)) {
        await step(host, position, next)
        position = next
      }
    }

    await expect(host.getByRole('heading', { name: 'Bạn chiến thắng!' })).toBeVisible()
    await expect(peer.getByRole('heading', { name: 'Mai chiến thắng!' })).toBeVisible()
    expect(blue.latest()?.round?.result).toEqual({ winner: 'blue', reason: 'exit' })
    expect(orange.latest()?.round?.result).toEqual(blue.latest()?.round?.result)
    await host.getByRole('button', { name: 'Sẵn sàng chơi lại' }).click()
    await peer.getByRole('button', { name: 'Sẵn sàng chơi lại' }).click()
    await expect(host.locator('[data-phase]')).toHaveAttribute('data-round', '2')
    expect(blue.layout()?.starts.blue).toEqual(maze.starts.orange)
    expect(errors).toEqual([])
  } finally {
    await peerBrowser.close()
  }
})

test('hai trình duyệt nhận tầm nhìn riêng, nhặt và dùng Radar có âm thanh', async ({ page: host, baseURL }) => {
  test.setTimeout(45_000)
  const peerBrowser = await chromium.launch({ channel: process.env.PLAYWRIGHT_PEER_CHANNEL ?? process.env.PLAYWRIGHT_CHANNEL })
  try {
    const peer = await peerBrowser.newPage({ viewport: { width: 1366, height: 768 } })
    const blue = snapshots(host)
    const orange = snapshots(peer)
    await host.addInitScript(() => {
      const create = AudioContext.prototype.createOscillator
      AudioContext.prototype.createOscillator = function () {
        const root = document.documentElement
        root.dataset.testOscillators = String(Number(root.dataset.testOscillators ?? 0) + 1)
        return create.call(this)
      }
    })
    const soundCount = () => host.evaluate(() => Number(document.documentElement.dataset.testOscillators ?? 0))
    await host.goto('/#/giao-huu')
    await host.getByLabel('Tên hiển thị').fill('Mai')
    await host.getByLabel('Tầm nhìn').selectOption('fog')
    await host.getByRole('button', { name: 'Tạo phòng mới' }).click()
    const code = await host.getByTestId('room-code').innerText()
    await expect.poll(soundCount).toBeGreaterThan(0)
    await peer.goto(`${baseURL}/#/giao-huu?phong=${code}`)
    await peer.getByLabel('Tên hiển thị').fill('An')
    await peer.getByRole('button', { name: 'Tham gia phòng' }).click()
    for (const player of [host, peer]) await player.getByRole('button', { name: 'Sẵn sàng', exact: true }).click()
    for (const player of [host, peer]) await expect(player.locator('[data-phase]')).toHaveAttribute('data-phase', 'PLAYING')

    const initial = blue.latest()!.round!
    const peerInitial = orange.latest()!.round!
    expect(blue.layout()).toBeUndefined()
    expect(orange.layout()).toBeUndefined()
    expect(initial.players.orange).toBeNull()
    expect(peerInitial.players.blue).toBeNull()
    expect(initial.field.exit).toBeNull()
    expect(initial.fog?.cells[cellIndex(peerInitial.own.position, initial.fog.size)]).toBe('0')
    expect(peerInitial.fog?.cells[cellIndex(initial.own.position, peerInitial.fog.size)]).toBe('0')
    expect(initial.field.pickups.every((item) => manhattan(item.position, initial.own.position) <= 4)).toBe(true)
    const radar = initial.field.pickups.find((item) => item.kind === 'radar')!
    const path = shortestPath(fogTerrain(initial.fog!), initial.own.position, radar.position)
    expect(path.length).toBeGreaterThan(1)
    let position = initial.own.position
    for (const next of path.slice(1)) {
      await step(host, position, next)
      position = next
    }
    await expect(host.getByRole('button', { name: 'Ô 1: Radar' })).toBeVisible()
    // Moving sends only the fog cells that changed, and the rebuilt map stays readable.
    expect(blue.patches()).toBeGreaterThan(0)
    expect(blue.latest()?.round?.fog?.cells).toHaveLength(initial.fog!.size ** 2)
    await expect(host.getByText('Đã nhặt Radar vào ô 1. Nhấn Space để dùng.')).toBeVisible()
    const count = await soundCount()
    await host.keyboard.press('Digit1')
    await host.keyboard.press('Space')
    await expect(host.getByText('Radar đã bật: thấy cả bản đồ và đối thủ trong 4 giây.')).toBeVisible()
    await expect.poll(soundCount).toBeGreaterThan(count)
    await expect(host.getByRole('button', { name: 'Ô 1: Trống' })).toBeVisible()
    await expect.poll(() => blue.latest()?.round?.players.orange?.position).toEqual(peerInitial.own.position)
    expect(blue.latest()?.round?.fog?.cells).toMatch(/^[34]+$/)
    expect(orange.latest()?.round?.players.blue).toBeNull()
    expect(orange.latest()?.round?.events).toEqual([])
    await expect.poll(() => blue.latest()?.round?.players.orange, { timeout: 5500 }).toBeNull()
    expect(blue.latest()?.round?.fog?.cells[cellIndex(peerInitial.own.position, initial.fog!.size)]).toBe('0')
    await host.getByRole('button', { name: 'Tắt âm thanh' }).click()
    await expect(host.getByRole('button', { name: 'Tắt âm thanh' })).toHaveAttribute('aria-pressed', 'true')
  } finally {
    await peerBrowser.close()
  }
})
