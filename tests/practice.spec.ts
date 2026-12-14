import { expect, test } from '@playwright/test'
import { directionNames, generateMaze, gridBeforeExit, neighbor, samePoint, shortestPath } from '@maze-duel/core'

const arrowKeys = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

test('từ trang chủ đến khi hoàn thành một ván solo bằng bàn phím', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'MAZE DUEL' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Hướng dẫn' }).click()
  await expect(page.getByRole('heading', { name: 'Cách chơi' })).toBeVisible()
  await page.getByRole('link', { name: 'Chơi luyện tập' }).click()
  const board = page.getByTestId('maze')
  await expect(board).toHaveAttribute('data-renderer', 'ready')
  await expect(board.locator('canvas')).toBeVisible()
  const seed = Number(await board.getAttribute('data-seed'))
  const maze = generateMaze('easy', seed)
  const start = maze.starts.blue
  const virtualTime = Date.now()
  await page.clock.install({ time: virtualTime })
  await page.clock.pauseAt(virtualTime + 1000)
  await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'COUNTDOWN')
  await page.keyboard.press('ArrowUp')
  await page.clock.runFor(3100)
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'PLAYING')
  await expect(board).toHaveAttribute('data-position', `${start.x},${start.y}`)
  await page.keyboard.press('KeyA')
  await page.clock.runFor(160)
  await expect(board).toHaveAttribute('data-position', `${start.x},${start.y}`)

  let current = start
  for (const target of [...maze.keys.blue, maze.exit]) {
    const grid = target === maze.exit ? maze : gridBeforeExit(maze)
    const path = shortestPath(grid, current, target)
    for (const step of path.slice(1)) {
      const direction = directionNames.find((heading) => samePoint(neighbor(current, heading), step))!
      await page.keyboard.press(arrowKeys[direction])
      await page.clock.runFor(200)
      await expect(board).toHaveAttribute('data-position', `${step.x},${step.y}`)
      current = step
    }
    await expect(board).toHaveAttribute('data-position', `${target.x},${target.y}`)
  }
  await expect(page.getByLabel('Bạn có 3/3 chìa khóa')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Đã thoát mê cung!' })).toBeVisible()
  await page.getByRole('button', { name: 'Chơi lại' }).click()
  await expect(board).not.toHaveAttribute('data-seed', String(seed))
  await expect(page.getByLabel('Bạn có 0/3 chìa khóa')).toBeVisible()
  expect(errors).toEqual([])
})

test('chọn độ khó, đấu với bot và mở Esc trong khi đồng hồ tiếp tục', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /25 × 25.*Khó/ }).click()
  const board = page.getByTestId('maze')
  await expect(board).toHaveAttribute('data-renderer', 'ready')
  await expect(board).toHaveAccessibleName('Mê cung 25 × 25')
  await page.getByRole('button', { name: 'Đấu với bot' }).click()
  await expect(board).toHaveAttribute('data-renderer', 'ready')
  await expect(page.getByLabel('Bot có 0/3 chìa khóa')).toBeVisible()
  await page.clock.install()
  await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
  await page.clock.runFor(3100)
  await expect(page.getByRole('timer')).toHaveText('03:00')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.clock.runFor(2000)
  await expect(page.getByRole('timer', { includeHidden: true })).toHaveText('02:58')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.clock.fastForward(180_000)
  await expect(page.getByRole('heading', { name: 'Bot chiến thắng' })).toBeVisible()
})

test('trang chủ và hướng dẫn vừa với màn hình 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Chọn độ khó' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tài khoản' })).toHaveAttribute('href', '#/tai-khoan')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Hướng dẫn' }).click()
  await expect(page.getByRole('heading', { name: 'Điều khiển' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
