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
import { firstParty, secureSession } from './http-security'

const registration = z.strictObject({ name: nameSchema, email: emailSchema, password: passwordSchema })
const login = z.strictObject({ email: emailSchema, password: passwordSchema })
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

export function tournamentApi(accounts: AccountStore, store: TournamentStore, operations: Administration) {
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

  const attempts = new Map<string, { count: number; expires: number }>()
  let pending = 0
  function limit(request: Request, email: string) {
    const now = Date.now()
    const range = 5 * 60 * 1000
    for (const [key, entry] of attempts) if (entry.expires <= now) attempts.delete(key)
    const ip = `ip:${request.ip}`
    const user = `email:${email}`
    if ((attempts.get(ip)?.count ?? 0) >= 120 || (attempts.get(user)?.count ?? 0) >= 12 || pending >= 4) {
      throw new TournamentError(429, 'Có nhiều lượt đăng nhập hoặc đăng ký. Hãy thử lại sau.')
    }
    for (const key of [ip, user]) {
      const current = attempts.get(key)
      if (current) current.count++
      else attempts.set(key, { count: 1, expires: now + range })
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
    limit(request, form.email)
    pending++
    try {
      const user = await accounts.create(form.name, form.email, form.password)
      if (!user) throw new TournamentError(409, 'Email này đã có tài khoản.')
      signedIn(request, response, user)
    } finally { pending-- }
  })
  api.post('/auth/login', async (request, response) => {
    const form = parse(login, request.body)
    limit(request, form.email)
    pending++
    try {
      const user = await accounts.authenticate(form.email, form.password)
      if (!user) throw new TournamentError(401, 'Email hoặc mật khẩu chưa đúng.')
      signedIn(request, response, user)
    } finally { pending-- }
  })
  api.post('/auth/logout', (request, response) => {
    accounts.endSession(cookieToken(request.headers.cookie))
    response.clearCookie(sessionCookie, cookieOptions).json(null)
  })
  api.get('/tournaments', (_request, response) => response.json(store.list()))
  api.get('/tournaments/:id', (request, response) =>
    response.json(store.detail(parse(idSchema, request.params.id), account(request), Date.now())))
  api.post('/tournaments/:id/register', (request, response) => {
    const user = required(request)
    store.register(parse(idSchema, request.params.id), user.id)
    response.json(null)
  })
  api.post('/organizer/tournaments', (request, response) => {
    required(request, true)
    const id = store.create(parse(eventSchema, request.body), Date.now())
    response.status(201).json({ id })
  })
  api.patch('/organizer/tournaments/:id/registrations/:userId', (request, response) => {
    required(request, true)
    const form = parse(decision, request.body)
    store.decide(parse(idSchema, request.params.id), parse(idSchema, request.params.userId), form.status, form.seed)
    response.json(null)
  })
  api.post('/organizer/tournaments/:id/draw', (request, response) => {
    const actor = required(request, true)
    store.draw(parse(idSchema, request.params.id), true, actor.id, operationTime())
    response.json(null)
  })
  api.patch('/organizer/matches/:id/schedule', (request, response) => {
    required(request, true)
    const form = parse(schedule, request.body)
    store.schedule(parse(idSchema, request.params.id), form.scheduledAt === null ? null : Date.parse(form.scheduledAt))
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
