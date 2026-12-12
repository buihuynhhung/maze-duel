import { defineConfig } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baseURL = 'http://127.0.0.1:4178'
process.env.MAZE_E2E_DB ??= join(mkdtempSync(join(tmpdir(), 'maze-duel-e2e-')), 'maze.sqlite')
process.env.MAZE_E2E_PASSWORD ??= randomBytes(18).toString('base64url')

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    viewport: { width: 1366, height: 768 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run build && npm run admin:create -- organizer@maze.test "Ban to chuc" && npm start',
      env: { PORT: '4180', MAZE_DB_PATH: process.env.MAZE_E2E_DB, MAZE_ADMIN_PASSWORD: process.env.MAZE_E2E_PASSWORD, MAZE_SECURE_COOKIE: '0' },
      url: 'http://127.0.0.1:4180/api/health',
    },
    {
      command: 'npm run dev:web -- --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
      env: { MAZE_SERVER_URL: 'http://127.0.0.1:4180' },
      url: baseURL,
    },
  ],
})
