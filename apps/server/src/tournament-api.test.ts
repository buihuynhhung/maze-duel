import express from 'express'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { defaultFormats } from '@maze-duel/core'
import { AccountStore, sessionCookie } from './accounts'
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

it('đổi mật khẩu khi nhập đúng mật khẩu cũ, giữ phiên hiện tại và đăng xuất phiên khác', async () => {
  const password = 'mat-khau-maze-test'
  const next = 'mat-khau-moi-maze-01'
  await accounts.create('Mai', 'mai@example.test', password)
  const cookie = async () => (await login('mai@example.test', password)).headers.get('set-cookie')!.split(';')[0]
  const here = await cookie()
  const elsewhere = await cookie()
  const me = async (session: string) => (await (await fetch(`${base}/auth/me`, { headers: { cookie: session } })).json()) as { email: string } | null
  const change = (current: string) => fetch(`${base}/auth/password`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: here }, body: JSON.stringify({ current, password: next }),
  })
  expect((await change('khong-dung-mat-khau')).status).toBe(403)
  expect(await me(elsewhere)).toMatchObject({ email: 'mai@example.test' })
  expect((await change(password)).status).toBe(200)
  expect(await me(here)).toMatchObject({ email: 'mai@example.test' })
  expect(await me(elsewhere)).toBeNull()
  expect((await login('mai@example.test', password)).status).toBe(401)
  expect((await login('mai@example.test', next)).status).toBe(200)
  expect((await fetch(`${base}/auth/password`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ current: next, password }),
  })).status).toBe(401)
}, 30_000)

it('đặt lại mật khẩu từ máy chủ và đăng xuất mọi phiên', async () => {
  const password = 'mat-khau-maze-test'
  const user = (await accounts.create('Mai', 'mai@example.test', password))!
  const token = accounts.startSession(user.id)
  expect(accounts.cachedAccount(token)?.id).toBe(user.id)
  expect(await accounts.resetPassword('khong-co@example.test', 'mat-khau-moi-maze-01')).toBe(false)
  expect(await accounts.resetPassword('mai@example.test', 'mat-khau-moi-maze-01')).toBe(true)
  expect(accounts.cachedAccount(token)).toBeNull()
  expect(await accounts.authenticate('mai@example.test', 'mat-khau-moi-maze-01')).toMatchObject({ id: user.id })
}, 30_000)

it('cấp quyền ban tổ chức cho tài khoản đã đăng ký trên trang', async () => {
  const user = (await accounts.create('Mai', 'mai@example.test', 'mat-khau-maze-test'))!
  const session = `${sessionCookie}=${accounts.startSession(user.id)}`
  const settings = { title: 'Cúp nội bộ', difficulty: 'easy', mode: 'full', maxDraws: 3, formats: defaultFormats }
  const create = () => fetch(`${base}/organizer/tournaments`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: session }, body: JSON.stringify(settings),
  })
  expect((await create()).status).toBe(403)
  expect(accounts.setRole('khong-co@example.test', 'organizer')).toBe('missing')
  expect(accounts.setRole('mai@example.test', 'organizer')).toBe('changed')
  expect(accounts.setRole('mai@example.test', 'organizer')).toBe('unchanged')
  expect(accounts.cachedAccount(session.split('=')[1])?.role).toBe('organizer')
  expect((await create()).status).toBe(201)
  expect(accounts.setRole('mai@example.test', 'player')).toBe('changed')
  expect((await create()).status).toBe(403)
}, 30_000)
