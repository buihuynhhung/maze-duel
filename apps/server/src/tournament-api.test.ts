import express from 'express'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { AccountStore } from './accounts'
import type { Administration } from './administration'
import { openDatabase } from './database'
import { tournamentApi } from './tournament-api'
import { TournamentStore } from './tournament-store'

let close = () => {}
let base = ''
let accounts: AccountStore

beforeEach(async () => {
  const db = openDatabase(':memory:')
  accounts = new AccountStore(db)
  const app = express()
  app.use('/api', tournamentApi(accounts, new TournamentStore(db), {} as Administration))
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  close = () => { server.close(); db.close() }
})
afterEach(() => close())

const login = (email: string, password: string) => fetch(`${base}/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
})

it('khóa theo cặp địa chỉ + email chỉ sau nhiều lần sai, không chặn tài khoản khác và báo Retry-After', async () => {
  const password = 'mat-khau-maze-test'
  await accounts.create('Mai', 'mai@example.test', password)
  await accounts.create('An', 'an@example.test', password)
  for (let i = 0; i < 3; i++) expect((await login('mai@example.test', password)).status).toBe(200)
  for (let i = 0; i < 8; i++) expect((await login('mai@example.test', 'sai-mat-khau-01')).status).toBe(401)
  const locked = await login('mai@example.test', password)
  expect(locked.status).toBe(429)
  expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(800)
  expect((await login('an@example.test', password)).status).toBe(200)
}, 30_000)

it('xếp hàng các lượt băm mật khẩu đồng thời thay vì từ chối', async () => {
  const password = 'mat-khau-maze-test'
  await accounts.create('Mai', 'mai@example.test', password)
  const results = await Promise.all(Array.from({ length: 10 }, () => login('mai@example.test', password)))
  expect(results.map((result) => result.status)).toEqual(Array(10).fill(200))
}, 30_000)
