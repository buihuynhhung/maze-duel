import express from 'express'
import type { ErrorRequestHandler, Request, Response } from 'express'
import { z } from 'zod'
import { maximumSpectatorDelay, minimumSpectatorDelay, stages } from '@maze-duel/core'
import type { Account } from '@maze-duel/core'
import { cookieToken, emailSchema, nameSchema, passwordSchema, sessionCookie, sessionMs } from './accounts'
import type { AccountStore } from './accounts'
import { TournamentError } from './tournament-store'
import type { TournamentStore } from './tournament-store'
import { operationTime } from './administration'
import type { Administration } from './administration'
import type { FriendlyStore } from './friendly-store'
import { clientAddress, firstParty, secureSession } from './http-security'
import { AttemptLimiter, Gate, GateFullError } from './limits'

const registration = z.strictObject({ name: nameSchema, email: emailSchema, password: passwordSchema })
const login = z.strictObject({ email: emailSchema, password: passwordSchema })
const passwordChange = z.strictObject({ current: passwordSchema, password: passwordSchema })
const bestOf = z.union([z.literal(1), z.literal(3), z.literal(5)])
const eventSchema = z.strictObject({
  title: z.string().trim().min(3).max(80), difficulty: z.enum(['easy', 'normal', 'hard']),
  mode: z.enum(['full', 'fog']), formats: z.record(z.enum(stages), bestOf), maxDraws: z.int().min(1).max(12),
})
const decision = z.strictObject({ status: z.enum(['approved', 'rejected']), seed: z.int().min(1).max(50).nullable() })
const schedule = z.strictObject({ scheduledAt: z.iso.datetime().nullable() })
const idSchema = z.uuid()
const justification = z.string().trim().min(5).max(500)
const requestFields = { requestId: z.uuid(), reason: justification }
const adminSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...requestFields, kind: z.enum(['pause', 'resume', 'restart', 'extend']) }),
  z.strictObject({ ...requestFields, kind: z.literal('award'), winner: z.enum(['blue', 'orange']), ground: z.enum(['absence', 'technical', 'draw']) }),
  z.strictObject({ ...requestFields, kind: z.literal('void'), gameNumber: z.int().min(0) }),
])
const viewModes = z.enum(['full', 'fog'])
const milliseconds = z.int().min(50).max(60_000)
const cooldown = z.int().min(0).max(60_000)
const tacticSchema = z.strictObject({
  enabled: z.strictObject({ radar: z.boolean(), speed: z.boolean(), trap: z.boolean(), shield: z.boolean() }),
  switches: z.boolean(), visionRadius: z.int().min(1).max(8),
  speedBonus: z.number().min(0).max(1), speedMs: milliseconds, slowReduction: z.number().min(0).max(0.8),
  slowMs: milliseconds, trapMs: milliseconds, radarMs: milliseconds, shieldMs: milliseconds,
  doorMs: milliseconds, doorCooldownMs: cooldown, itemCooldownMs: cooldown,
})
const operationsSchema = z.strictObject({
  title: z.string().trim().min(3).max(80), mode: viewModes, difficulty: z.enum(['easy', 'normal', 'hard']),
  reason: justification, operations: z.strictObject({
    spectatorEnabled: z.boolean(), spectatorDelay: z.int().min(minimumSpectatorDelay).max(maximumSpectatorDelay),
    roundSeconds: z.int().min(10).max(180), stageModes: z.partialRecord(z.enum(stages), viewModes), tactics: tacticSchema,
  }),
})

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const input = schema.safeParse(value)
  if (!input.success) throw new TournamentError(400, 'Dữ liệu không hợp lệ. Hãy kiểm tra các trường đã nhập.')
  return input.data
}

export function tournamentApi(accounts: AccountStore, store: TournamentStore, operations: Administration, friendly?: FriendlyStore) {
  const api = express.Router()
  const account = (request: Request) => accounts.account(cookieToken(request.headers.cookie))
  const required = (request: Request, organizer = false): Account => {
    const user = account(request)
    if (!user) throw new TournamentError(401, 'Bạn cần đăng nhập.')
    if (organizer && user.role !== 'organizer') throw new TournamentError(403, 'Thao tác dành cho ban tổ chức.')
    return user
  }
  const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/', secure: secureSession } as const
  const signedIn = (request: Request, response: Response, user: Account) => {
    accounts.endSession(cookieToken(request.headers.cookie))
    response.cookie(sessionCookie, accounts.startSession(user.id), { ...cookieOptions, maxAge: sessionMs })
    return response.json(user)
  }

  // Only failures count, so a busy shared address (a school or office NAT) is not locked out by its own
  // successful sign-ins, and a lockout on one email does not spill over to other accounts.
  const minute = 60 * 1000
  const failedPerAccount = new AttemptLimiter(8, 15 * minute)
  const failedPerAddress = new AttemptLimiter(60, 15 * minute)
  const registrations = new AttemptLimiter(100, 60 * minute)
  // scrypt is CPU-bound: a few run at once and the rest wait their turn instead of being refused.
  const hashing = new Gate(4, 64)
  const address = (request: Request) => clientAddress(request.headers, request.socket.remoteAddress)
  function refuse(response: Response, waitMs: number, message: string): never {
    response.setHeader('Retry-After', String(Math.max(1, Math.ceil(waitMs / 1000))))
    throw new TournamentError(429, message)
  }
  async function hashed<T>(response: Response, task: () => Promise<T>) {
    try {
      return await hashing.run(task)
    } catch (error) {
      if (error instanceof GateFullError) refuse(response, 5000, 'Máy chủ đang bận xử lý đăng nhập. Hãy thử lại sau vài giây.')
      throw error
    }
  }

  api.use((request, response, next) => {
    response.setHeader('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !firstParty(request.headers)) {
      throw new TournamentError(403, 'Yêu cầu cần đến từ trang Maze Duel.')
    }
    next()
  })
  api.use(express.json({ limit: '12kb' }))
  api.get('/auth/me', (request, response) => response.json(account(request)))
  api.post('/auth/register', async (request, response) => {
    const form = parse(registration, request.body)
    const key = address(request)
    const wait = registrations.retryAfter(key, Date.now())
    if (wait) refuse(response, wait, 'Địa chỉ mạng này đã tạo nhiều tài khoản. Hãy thử lại sau.')
    registrations.hit(key, Date.now())
    const user = await hashed(response, () => accounts.create(form.name, form.email, form.password))
    if (!user) throw new TournamentError(409, 'Email này đã có tài khoản.')
    signedIn(request, response, user)
  })
  api.post('/auth/login', async (request, response) => {
    const form = parse(login, request.body)
    const ip = address(request)
    const account = `${ip}\n${form.email}`
    const wait = Math.max(failedPerAccount.retryAfter(account, Date.now()), failedPerAddress.retryAfter(ip, Date.now()))
    if (wait) refuse(response, wait, 'Đăng nhập sai quá nhiều lần. Hãy thử lại sau.')
    const user = await hashed(response, () => accounts.authenticate(form.email, form.password))
    if (!user) {
      failedPerAccount.hit(account, Date.now())
      failedPerAddress.hit(ip, Date.now())
      throw new TournamentError(401, 'Email hoặc mật khẩu chưa đúng.')
    }
    failedPerAccount.clear(account)
    signedIn(request, response, user)
  })
  api.post('/auth/password', async (request, response) => {
    const user = required(request)
    const form = parse(passwordChange, request.body)
    const key = `password\n${user.id}`
    const wait = failedPerAccount.retryAfter(key, Date.now())
    if (wait) refuse(response, wait, 'Nhập sai mật khẩu hiện tại quá nhiều lần. Hãy thử lại sau.')
    const token = cookieToken(request.headers.cookie)
    if (!await hashed(response, () => accounts.changePassword(user.id, form.current, form.password, token))) {
      failedPerAccount.hit(key, Date.now())
      throw new TournamentError(403, 'Mật khẩu hiện tại chưa đúng.')
    }
    failedPerAccount.clear(key)
    response.json(null)
  })
  api.post('/auth/logout', (request, response) => {
    accounts.endSession(cookieToken(request.headers.cookie))
    response.clearCookie(sessionCookie, cookieOptions).json(null)
  })
  api.get('/friendly/leaderboard', (_request, response) => response.json(friendly?.leaderboard() ?? []))
  api.get('/friendly/history', (request, response) => response.json(friendly?.history(required(request).id) ?? []))
  api.get('/tournaments', (_request, response) => response.json(store.list()))
  api.get('/tournaments/:id', (request, response) =>
    response.json(store.detail(parse(idSchema, request.params.id), account(request), Date.now())))
  api.post('/tournaments/:id/register', (request, response) => {
    const user = required(request)
    store.register(parse(idSchema, request.params.id), user.id)
    response.json(null)
  })
  api.delete('/tournaments/:id/register', (request, response) => {
    const user = required(request)
    store.withdraw(parse(idSchema, request.params.id), user.id, operationTime())
    response.json(null)
  })
  api.put('/organizer/tournaments/:id', (request, response) => {
    const actor = required(request, true)
    store.edit(parse(idSchema, request.params.id), parse(eventSchema, request.body), actor, operationTime())
    response.json(null)
  })
  api.delete('/organizer/tournaments/:id', (request, response) => {
    required(request, true)
    store.remove(parse(idSchema, request.params.id))
    response.json(null)
  })
  api.post('/organizer/tournaments', (request, response) => {
    required(request, true)
    const id = store.create(parse(eventSchema, request.body), Date.now())
    response.status(201).json({ id })
  })
  api.patch('/organizer/tournaments/:id/registrations/:userId', (request, response) => {
    const actor = required(request, true)
    const form = parse(decision, request.body)
    store.decide(parse(idSchema, request.params.id), parse(idSchema, request.params.userId), form.status, form.seed,
      actor.id, operationTime())
    response.json(null)
  })
  api.post('/organizer/tournaments/:id/draw', (request, response) => {
    const actor = required(request, true)
    store.draw(parse(idSchema, request.params.id), true, actor.id, operationTime())
    response.json(null)
  })
  api.patch('/organizer/matches/:id/schedule', (request, response) => {
    const actor = required(request, true)
    const form = parse(schedule, request.body)
    store.schedule(parse(idSchema, request.params.id), form.scheduledAt === null ? null : Date.parse(form.scheduledAt),
      actor.id, operationTime())
    response.json(null)
  })
  api.get('/matches/:id/watch', (request, response) => {
    const user = required(request)
    response.json(operations.watch(parse(idSchema, request.params.id), user, operationTime()))
  })
  api.get('/organizer/tournaments/:id/operations', (request, response) => {
    required(request, true)
    response.json(operations.status(parse(idSchema, request.params.id), Date.now()))
  })
  api.patch('/organizer/tournaments/:id/settings', (request, response) => {
    const actor = required(request, true)
    const { reason, ...settings } = parse(operationsSchema, request.body)
    operations.settings(parse(idSchema, request.params.id), settings, actor, reason, operationTime())
    response.json(null)
  })
  api.get('/organizer/tournaments/:id/audit', (request, response) => {
    required(request, true)
    const before = request.query.before === undefined ? null : parse(z.coerce.number().int().min(1), request.query.before)
    response.json(store.auditPage(parse(idSchema, request.params.id), before))
  })
  api.get('/organizer/tournaments/:id/results.csv', (request, response) => {
    required(request, true)
    const id = parse(idSchema, request.params.id)
    response.setHeader('Content-Type', 'text/csv; charset=utf-8')
    response.attachment(`maze-duel-${id}.csv`).send(operations.csv(id, Date.now()))
  })
  api.post('/organizer/matches/:id/control', (request, response) => {
    const actor = required(request, true)
    operations.control(parse(idSchema, request.params.id), actor, parse(adminSchema, request.body), operationTime())
    response.json(null)
  })
  api.get('/organizer/matches/:id/replays', (request, response) => {
    required(request, true)
    response.json(store.replayList(parse(idSchema, request.params.id)))
  })
  api.get('/organizer/replays/:id', (request, response) => {
    required(request, true)
    response.json(store.replay(parse(idSchema, request.params.id)))
  })
  api.get('/organizer/replays/:id/trace.json', (request, response) => {
    required(request, true)
    const id = parse(idSchema, request.params.id)
    response.attachment(`maze-duel-replay-${id}.json`).json(store.replayTrace(id))
  })

  const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
    if (error instanceof TournamentError) response.status(error.status).json({ error: error.message })
    else if (typeof error === 'object' && error && 'status' in error && (error.status === 400 || error.status === 413)) {
      response.status(error.status).json({ error: 'Nội dung yêu cầu không hợp lệ hoặc quá lớn.' })
    } else {
      process.stderr.write('Không thể hoàn tất yêu cầu giải đấu.\n')
      response.status(500).json({ error: 'Máy chủ chưa thể hoàn tất thao tác.' })
    }
  }
  api.use(errorHandler)
  return api
}
