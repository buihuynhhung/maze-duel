import { randomInt } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import type { Socket } from 'socket.io'
import { z } from 'zod'
import { directionNames, friendlyIdleMs, roomCodePattern, sides, tickMs } from '@maze-duel/core'
import type { ClientEvents, CommandError, Entry, Reply, RoomClosedReason, ServerEvents, Session } from '@maze-duel/core'
import { Room } from './room'
import { AccountStore, cookieToken } from './accounts'
import { openDatabase } from './database'
import { tournamentApi } from './tournament-api'
import { TournamentError, TournamentStore } from './tournament-store'
import { Administration, operationTime as now } from './administration'
import { clientAddress, firstParty, responseSecurity, trustLocalProxy } from './http-security'
import { dueTicks } from './tick-clock'
import { ReplayWriter } from './replay-writer'
import { FriendlyStore } from './friendly-store'
import { positiveSetting, Tally } from './limits'

const app = express()
const db = openDatabase()
const accounts = new AccountStore(db)
const tournaments = new TournamentStore(db)
const replays = new ReplayWriter(tournaments)
app.disable('x-powered-by')
if (trustLocalProxy) app.set('trust proxy', 1)
app.use(responseSecurity)
app.get('/api/health', (_request, response) => response.json({ ok: true }))
const server = createServer(app)
server.requestTimeout = 30_000
server.headersTimeout = 15_000

type SocketData = { code?: string; address: string; watching?: string }
const maxRooms = positiveSetting('MAZE_MAX_ROOMS', 150)
const roomsPerAddress = positiveSetting('MAZE_ROOMS_PER_ADDRESS', 30)
const connectionsPerAddress = positiveSetting('MAZE_CONNECTIONS_PER_ADDRESS', 120)
const connections = new Tally()
// A seat is reserved when the handshake is allowed, because parallel handshakes would otherwise all pass
// before any of them counts. It is returned when the transport closes, when the handshake fails, or after
// a grace period if neither ever happens.
const reservations = new WeakMap<object, { address: string; timer?: NodeJS.Timeout }>()
function reserve(request: object, address: string) {
  connections.add(address)
  const timer = setTimeout(() => release(request), 10_000)
  timer.unref()
  reservations.set(request, { address, timer })
}
function release(request: object) {
  const seat = reservations.get(request)
  if (!seat) return
  clearTimeout(seat.timer)
  reservations.delete(request)
  connections.remove(seat.address)
}
type GameSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>
const io = new Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>(server, {
  maxHttpBufferSize: 2048,
  pingInterval: 5000,
  pingTimeout: 5000,
  allowRequest(request, callback) {
    // Called for handshakes only, so a refused client backs off instead of reconnecting in a loop.
    const address = clientAddress(request.headers, request.socket.remoteAddress)
    if (!firstParty(request.headers)) return callback('origin', false)
    if (connections.count(address) >= connectionsPerAddress) return callback('limited', false)
    reserve(request, address)
    callback(null, true)
  },
})

const rooms = new Map<string, Room>()
const administration = new Administration(tournaments, rooms, publish, dropRoom)
const audienceOf = (matchId: string) => `watch:${matchId}`
administration.audience = {
  has: (matchId) => (io.sockets.adapter.rooms.get(audienceOf(matchId))?.size ?? 0) > 0,
  send: (matchId, update) => { io.to(audienceOf(matchId)).emit('watch:update', update) },
  close: (matchId, message) => {
    io.to(audienceOf(matchId)).emit('watch:closed', message)
    io.in(audienceOf(matchId)).socketsLeave(audienceOf(matchId))
  },
}
const friendlyResults = new FriendlyStore(db)
app.use('/api', tournamentApi(accounts, tournaments, administration, friendlyResults))
app.use(express.static(fileURLToPath(new URL('../../web/dist/', import.meta.url))))
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const name = z.string().trim().min(1).max(24).regex(/^[^\p{Cc}\p{Cf}]+$/u)
const code = z.string().regex(roomCodePattern)
const createSchema = z.strictObject({ name, difficulty: z.enum(['easy', 'normal', 'hard']), mode: z.enum(['full', 'fog']) })
const joinSchema = z.strictObject({ name, code })
const resumeSchema = z.strictObject({ code, token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
const readySchema = z.strictObject({ ready: z.boolean() })
const matchSchema = z.strictObject({ matchId: z.uuid() })
const inputSchema = z.strictObject({
  seq: z.int().min(1),
  roundNumber: z.int().min(1),
  direction: z.enum(directionNames).nullable(),
})
const actionSchema = z.strictObject({
  seq: z.int().min(1),
  roundNumber: z.int().min(1),
  action: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('use'), slot: z.union([z.literal(0), z.literal(1)]) }),
    z.strictObject({ kind: z.literal('switch') }),
  ]),
})

function uniqueCode() {
  let candidate: string
  do {
    candidate = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
  } while (rooms.has(candidate))
  return candidate
}

function publish(room: Room, options: { layout?: boolean; reliable?: boolean } = {}) {
  room.revision++
  const stamp = now()
  room.recordState(stamp)
  administration.capture(room, stamp, options.reliable)
  for (const side of sides) {
    const id = room.members[side]?.socketId
    if (!id) continue
    const socket = io.sockets.sockets.get(id)
    if (room.official && socket && socketAccount(socket)?.id !== room.official.seats[side].id) {
      queueMicrotask(() => socket.disconnect(true))
      continue
    }
    const snapshot = room.snapshot(stamp, options.layout, side, 'delta')
    const target = io.to(id)
    if (options.reliable) target.emit('room:snapshot', snapshot)
    else target.volatile.emit('room:snapshot', snapshot)
  }
}

function dropRoom(id: string, reason: RoomClosedReason = 'bracket') {
  const room = rooms.get(id)
  if (!room) return
  rooms.delete(id)
  for (const side of sides) {
    const socketId = room.members[side]?.socketId
    const socket = socketId && io.sockets.sockets.get(socketId)
    if (!socket) continue
    socket.data.code = undefined
    socket.emit('room:closed', reason)
    socket.disconnect(true)
  }
}

function socketAccount(socket: GameSocket) {
  return accounts.cachedAccount(cookieToken(socket.handshake.headers.cookie))
}

function boundSeat(socket: GameSocket) {
  const room = socket.data.code && rooms.get(socket.data.code)
  const side = room && room.sideFor(socket.id)
  return room && side ? { room, side } : null
}

function currentSeat(socket: GameSocket) {
  const seat = boundSeat(socket)
  if (seat?.room.official && socketAccount(socket)?.id !== seat.room.official.seats[seat.side].id) return null
  return seat
}

function entry(socket: GameSocket, room: Room, session: Session): Reply<Entry> {
  socket.data.code = room.code
  publish(room, { reliable: true })
  return { ok: true, value: { session, snapshot: room.snapshot(now(), true, session.side) } }
}

const failure = (error: CommandError) => ({ ok: false, error } as const)
let closing = false

io.engine.on('connection', (transport: { request: object; once(event: 'close', listener: () => void): void }) => {
  const seat = reservations.get(transport.request)
  if (seat) clearTimeout(seat.timer)
  transport.once('close', () => release(transport.request))
})
io.engine.on('connection_error', (error: { req: object }) => release(error.req))

io.on('connection', (socket) => {
  socket.data.address = clientAddress(socket.handshake.headers, socket.conn.remoteAddress)
  let budget = 45
  let last = now()
  let entryMode: 'create' | 'join' | undefined
  function take(cost = 1) {
    const stamp = now()
    budget = Math.min(45, budget + (stamp - last) * 0.025)
    last = stamp
    if (budget < cost) return false
    budget -= cost
    return true
  }

  socket.on('room:create', (payload, reply) => {
    if (typeof reply !== 'function') return
    if (!take(8)) return reply(failure('limited'))
    const request = createSchema.safeParse(payload)
    if (!request.success) return reply(failure('invalid'))
    const previous = currentSeat(socket)
    if (previous) {
      const member = previous.room.members[previous.side]!
      if (entryMode !== 'create' || member.name !== request.data.name || previous.room.difficulty !== request.data.difficulty ||
        previous.room.mode !== request.data.mode) {
        return reply(failure('already'))
      }
      return reply(entry(socket, previous.room, { code: previous.room.code, token: member.token, side: previous.side }))
    }
    if (closing || rooms.size >= maxRooms) return reply(failure('busy'))
    const owned = [...rooms.values()].filter((room) => !room.official && room.owner === socket.data.address).length
    if (owned >= roomsPerAddress) return reply(failure('quota'))
    const room = new Room(uniqueCode(), request.data.difficulty, request.data.mode)
    room.owner = socket.data.address
    room.touch(now())
    rooms.set(room.code, room)
    entryMode = 'create'
    reply(entry(socket, room, room.join(request.data.name, socket.id, socketAccount(socket)?.id ?? null)!))
  })
  socket.on('room:join', (payload, reply) => {
    if (typeof reply !== 'function') return
    if (!take(6)) return reply(failure('limited'))
    const request = joinSchema.safeParse(payload)
    if (!request.success) return reply(failure('invalid'))
    const previous = currentSeat(socket)
    if (previous) {
      const member = previous.room.members[previous.side]!
      if (entryMode !== 'join' || previous.room.code !== request.data.code || member.name !== request.data.name) {
        return reply(failure('already'))
      }
      return reply(entry(socket, previous.room, { code: previous.room.code, token: member.token, side: previous.side }))
    }
    const room = rooms.get(request.data.code)
    if (!room) return reply(failure('missing'))
    const session = room.join(request.data.name, socket.id, socketAccount(socket)?.id ?? null)
    if (!session) return reply(failure('full'))
    room.touch(now())
    entryMode = 'join'
    reply(entry(socket, room, session))
  })
  socket.on('room:resume', (payload, reply) => {
    if (typeof reply !== 'function') return
    if (!take(4)) return reply(failure('limited'))
    const request = resumeSchema.safeParse(payload)
    if (!request.success) return reply(failure('invalid'))
    const room = rooms.get(request.data.code)
    if (!room || room.official) return reply(failure('missing'))
    const existing = currentSeat(socket)
    if (existing && (existing.room !== room || existing.room.members[existing.side]?.token !== request.data.token)) {
      return reply(failure('already'))
    }
    const resumed = room.resume(request.data.token, socket.id, now())
    if (!resumed) return reply(failure('session'))
    if (resumed.previousSocket && resumed.previousSocket !== socket.id) {
      io.to(resumed.previousSocket).emit('room:replaced')
      io.sockets.sockets.get(resumed.previousSocket)?.disconnect(true)
    }
    reply(entry(socket, room, resumed.session))
  })
  socket.on('match:enter', (payload, reply) => {
    if (typeof reply !== 'function') return
    if (!take(4)) return reply(failure('limited'))
    const request = matchSchema.safeParse(payload)
    if (!request.success) return reply(failure('invalid'))
    const account = socketAccount(socket)
    if (!account) return reply(failure('sign-in'))
    const { matchId } = request.data
    const existing = boundSeat(socket)
    if (existing && existing.room.code !== matchId) return reply(failure('already'))
    if ([...rooms.values()].some((room) => room.code !== matchId && room.holdsOfficialSeat(account.id))) {
      return reply(failure('already'))
    }
    try {
      const stamp = now()
      const official = tournaments.room(matchId, account.id, stamp)
      let room = rooms.get(matchId)
      if (!room) {
        if (closing || rooms.size >= maxRooms) return reply(failure('busy'))
        room = new Room(matchId, official.difficulty, official.mode, official)
        rooms.set(matchId, room)
      }
      // Resolve an elapsed reconnection window before assigning a fresh socket.
      const resumed = room.joinOfficial(account.id, socket.id, stamp)
      if (!resumed) return reply(failure('inactive'))
      if (resumed.previousSocket && resumed.previousSocket !== socket.id) {
        io.to(resumed.previousSocket).emit('room:replaced')
        io.sockets.sockets.get(resumed.previousSocket)?.disconnect(true)
      }
      reply(entry(socket, room, resumed.session))
    } catch (error) {
      if (!(error instanceof TournamentError)) {
        process.stderr.write('Không thể mở phòng thi đấu chính thức.\n')
        return reply(failure('busy'))
      }
      reply(failure(error.status === 403 ? 'forbidden' : error.status === 425 ? 'scheduled' : error.status === 404 ? 'missing' : 'inactive'))
    }
  })
  socket.on('room:ready', (payload, reply) => {
    if (typeof reply !== 'function') return
    if (!take(2)) return reply(failure('limited'))
    const request = readySchema.safeParse(payload)
    const seat = currentSeat(socket)
    if (!request.success) return reply(failure('invalid'))
    if (!seat) return reply(failure('session'))
    const before = seat.room.phase
    const stamp = now()
    if (!seat.room.canReady(stamp)) return reply(failure('inactive'))
    try {
      if (seat.room.official && request.data.ready) {
        const peer = seat.side === 'blue' ? 'orange' : 'blue'
        const accountId = seat.room.official.seats[seat.side].id
        tournaments.room(seat.room.code, accountId, stamp)
        if (seat.room.members[peer]?.ready) seat.room.updateSeries(tournaments.begin(seat.room.code, accountId, stamp))
      }
      if (!seat.room.setReady(seat.side, request.data.ready, stamp)) return reply(failure('inactive'))
    } catch (error) {
      if (error instanceof TournamentError) return reply(failure(error.status === 425 ? 'scheduled' : 'inactive'))
      process.stderr.write('Không thể bắt đầu ván thi đấu.\n')
      return reply(failure('busy'))
    }
    publish(seat.room, { layout: before !== 'COUNTDOWN' && seat.room.phase === 'COUNTDOWN', reliable: true })
    reply({ ok: true, value: undefined })
  })
  socket.on('room:leave', (reply) => {
    if (typeof reply !== 'function') return
    if (!take(2)) return reply(failure('limited'))
    const seat = currentSeat(socket)
    if (!seat) return reply(failure('session'))
    if (seat.room.official) seat.room.disconnect(seat.side, now())
    else seat.room.leave(seat.side)
    socket.data.code = undefined
    entryMode = undefined
    if (seat.room.empty) rooms.delete(seat.room.code)
    else publish(seat.room, { reliable: true })
    reply({ ok: true, value: undefined })
  })
  socket.on('game:input', (payload) => {
    if (!take()) return
    const seat = currentSeat(socket)
    if (!seat) return
    const request = inputSchema.safeParse(payload)
    if (request.success) seat.room.input(seat.side, request.data, now())
  })
  socket.on('game:action', (payload) => {
    if (!take()) return
    const seat = currentSeat(socket)
    if (!seat) return
    const request = actionSchema.safeParse(payload)
    if (request.success) seat.room.action(seat.side, request.data)
  })
  socket.on('room:sync', (reply) => {
    if (typeof reply !== 'function') return
    if (!take(3)) return reply(failure('limited'))
    const seat = currentSeat(socket)
    if (!seat) return reply(failure('session'))
    reply({ ok: true, value: seat.room.snapshot(now(), true, seat.side) })
  })
  socket.on('watch:join', (payload, reply) => {
    if (typeof reply !== 'function') return
    if (!take(4)) return reply({ ok: false, error: 'Bạn thao tác quá nhanh. Hãy thử lại sau giây lát.' })
    const request = matchSchema.safeParse(payload)
    if (!request.success) return reply({ ok: false, error: 'Không tìm thấy trận đấu.' })
    const account = socketAccount(socket)
    if (!account) return reply({ ok: false, error: 'Bạn cần đăng nhập.' })
    try {
      const view = administration.join(request.data.matchId, account, now())
      if (socket.data.watching) void socket.leave(audienceOf(socket.data.watching))
      socket.data.watching = request.data.matchId
      void socket.join(audienceOf(request.data.matchId))
      reply({ ok: true, value: view })
    } catch (error) {
      if (error instanceof TournamentError) return reply({ ok: false, error: error.message })
      log('Không thể mở chế độ khán giả.')
      reply({ ok: false, error: 'Máy chủ chưa thể mở trận để theo dõi.' })
    }
  })
  socket.on('clock:ping', (reply) => {
    if (typeof reply === 'function' && take()) reply(now())
  })
  socket.on('disconnect', () => {
    const seat = boundSeat(socket)
    if (!seat) return
    seat.room.disconnect(seat.side, now())
    publish(seat.room, { reliable: true })
  })
})

const log = (message: string) => process.stderr.write(message + '\n')
const describe = (error: unknown) => error instanceof Error ? error.message : String(error)

/**
 * Stores what an official room owes the database: a finished game, a game handed to the organizers
 * after a reconnection timeout, or the replay of a cancelled game. Results are written at once in a
 * small transaction; replays go to the ReplayWriter so compression never stalls the game loop.
 * Returns false when SQLite failed and the same work must be retried.
 */
function persist(room: Room, stamp: number) {
  const result = room.pendingResult
  if (result) {
    const archive = room.archive('finished', stamp)
    try {
      room.updateSeries(tournaments.recordRound(room.code, result.number, result.result, stamp))
    } catch {
      log('Chưa lưu được kết quả ván chính thức. Máy chủ sẽ thử lại.')
      return false
    }
    if (archive) replays.enqueue(archive)
    room.clearRecording()
  }
  const review = room.pendingReview
  if (review) {
    const archive = room.archive('aborted', stamp)
    try {
      room.updateSeries(tournaments.flagDisconnect(room.code, review.number, review.absent, stamp, undefined, archive?.view.id ?? null))
      room.clearReview()
      if (archive) replays.enqueue(archive)
      room.clearRecording()
    } catch (error) {
      if (!(error instanceof TournamentError)) {
        log('Chưa chuyển được trận sang chờ xử lý. Máy chủ sẽ thử lại.')
        return false
      }
      // The match moved on in the meantime, for example through an organizer decision.
      room.clearReview()
      log(`Bỏ qua yêu cầu chờ xử lý của trận ${room.code}: ${error.message}`)
      try { room.updateSeries(tournaments.series(room.code)) } catch (lookup) { log(describe(lookup)) }
    }
  }
  if (room.phase === 'CANCELLED' && room.hasRecording) {
    replays.enqueue(room.archive('aborted', stamp)!)
    room.clearRecording()
  }
  return true
}

let nextTick = now() + tickMs
let stallReportedAt = 0
const retryAt = new Map<string, number>()
const loop = setInterval(() => {
  const stamp = now()
  administration.prune(stamp)
  const plan = dueTicks(stamp, nextTick)
  nextTick = plan.nextTick
  if (plan.skipped && stamp - stallReportedAt >= 10_000) {
    stallReportedAt = stamp
    log(`Vòng mô phỏng bị chậm, đã bỏ ${plan.skipped} nhịp để theo kịp thời gian thực.`)
  }
  const updates = new Map<Room, boolean>()
  for (const tick of plan.ticks) {
    for (const [roomCode, room] of rooms) {
      const before = room.phase
      const changed = room.advance(tick)
      if (!room.official && room.idleFor(tick) >= friendlyIdleMs) {
        dropRoom(roomCode, 'idle')
        continue
      }
      const owed = Boolean(room.pendingResult || room.pendingReview || (room.phase === 'CANCELLED' && room.hasRecording))
      if (owed) {
        if (stamp < (retryAt.get(roomCode) ?? 0)) continue
        if (!persist(room, stamp)) {
          retryAt.set(roomCode, stamp + 1000)
          updates.delete(room)
          continue
        }
        retryAt.delete(roomCode)
        updates.set(room, true)
      }
      const friendly = room.pendingFriendly
      if (friendly) {
        // Losing one line of friendly history is better than holding the game loop on a busy database.
        try { friendlyResults.record(friendly, stamp) } catch (error) { log(`Chưa ghi được kết quả giao hữu: ${describe(error)}`) }
        room.markFriendlyLogged(friendly.number)
      }
      if (!changed && room.phase === 'PAUSED') administration.capture(room, stamp)
      if (room.empty) rooms.delete(roomCode)
      else if (changed) updates.set(room, before !== room.phase || updates.get(room) === true)
    }
  }
  for (const [room, reliable] of updates) publish(room, { reliable })
  if (plan.ticks.length) administration.pump(stamp)
}, tickMs / 2)
loop.unref()

function shutdown(signal: string) {
  if (closing) return
  closing = true
  process.stdout.write(`Nhận ${signal}. Đang lưu kết quả và đóng kết nối…\n`)
  clearInterval(loop)
  const stamp = now()
  for (const room of rooms.values()) {
    persist(room, stamp)
    if (!room.hasRecording) continue
    // Keep the record of a game interrupted by the restart for later disputes.
    replays.enqueue(room.archive('aborted', stamp)!)
    room.clearRecording()
  }
  const finish = (code: number) => {
    try { db.close() } catch (error) { log(describe(error)) }
    process.exit(code)
  }
  setTimeout(() => finish(1), 5000).unref()
  void io.close(() => { void replays.flush().then(() => finish(0)) })
}
process.once('SIGTERM', () => shutdown('SIGTERM'))
process.once('SIGINT', () => shutdown('SIGINT'))

const port = Number(process.env.PORT ?? 3001)
const host = process.env.HOST ?? '127.0.0.1'
server.listen(port, host, () => {
  const listener = server.address()
  if (listener && typeof listener !== 'string') process.stdout.write(`Maze Duel · http://${host}:${listener.port}\n`)
})
