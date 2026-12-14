import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { availableParallelism, cpus, platform, release, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { defaultFormats, directionNames } from '@maze-duel/core'
import type { ClientEvents, RoomSnapshot, ServerEvents } from '@maze-duel/core'
import { AccountStore, sessionCookie } from '../apps/server/src/accounts'
import { openDatabase } from '../apps/server/src/database'
import { TournamentStore } from '../apps/server/src/tournament-store'

const roomCount = 10
const watchersPerRoom = 3
const duration = 60_000

function fixtures(path: string) {
  const db = openDatabase(path)
  const accounts = new AccountStore(db)
  const tournaments = new TournamentStore(db)
  const insert = db.prepare('INSERT INTO users(id,email,name,password_hash,role) VALUES (?,?,?,?,?)')
  function member(name: string) {
    const id = randomUUID()
    insert.run(id, `${id}@load.test`, name, 'fixture', 'player')
    return { id, cookie: `${sessionCookie}=${accounts.startSession(id)}` }
  }
  try {
    return Array.from({ length: roomCount }, (_, index) => {
      const title = `Kiểm tải ${index + 1}`
      const event = tournaments.create({
        title, difficulty: 'hard', mode: 'fog', formats: { ...defaultFormats, final: 1 }, maxDraws: 1,
      }, Date.now())
      const players = ['Xanh', 'Cam'].map((name, seat) => {
        const user = member(name)
        tournaments.register(event, user.id)
        tournaments.decide(event, user.id, 'approved', seat + 1)
        return user
      })
      tournaments.draw(event, false)
      const matchId = tournaments.detail(event, null, Date.now()).matches[0].matchId
      return { matchId, players, viewers: Array.from({ length: watchersPerRoom }, (_, viewer) => member(`Khán giả ${viewer + 1}`)) }
    })
  } finally { db.close() }
}

function stats(values: number[]) {
  assert.ok(values.length > 0)
  const ordered = [...values].sort((a, b) => a - b)
  return {
    count: values.length,
    p95Ms: Number(ordered[Math.ceil(values.length * 0.95) - 1].toFixed(2)),
    maxMs: Number(ordered.at(-1)!.toFixed(2)),
  }
}

async function run(path: string) {
  const rooms = fixtures(path)
  const env = { ...process.env, HOST: '127.0.0.1', PORT: '0', MAZE_DB_PATH: path, NODE_ENV: 'production' }
  const child = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/index.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const sockets: Socket<ServerEvents, ClientEvents>[] = []
  const spectators: Socket<ServerEvents, ClientEvents>[] = []
  const startup = AbortSignal.timeout(10_000)
  let disconnects = 0
  let pingErrors = 0
  const latency: number[] = []
  const gaps: number[] = []
  const joinLatency: number[] = []
  const spectatorGaps: number[] = []
  let snapshotBytes = 0
  let snapshotCount = 0
  try {
    const [line] = await once(child.stdout, 'data', { signal: startup }) as [Buffer]
    const base = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert.ok(base, line.toString())
    const players = await Promise.all(rooms.flatMap(({ matchId, players }) => players.map(async ({ cookie }) => {
      const socket: Socket<ServerEvents, ClientEvents> = io(base, {
        autoConnect: false, reconnection: false, transports: ['websocket'], extraHeaders: { cookie }, timeout: 5000,
      })
      sockets.push(socket)
      let frame: RoomSnapshot | undefined
      let last = 0
      let count = 0
      socket.on('disconnect', () => { disconnects++ })
      socket.on('room:snapshot', (snapshot) => {
        frame = snapshot
        if (snapshot.phase !== 'PLAYING') return
        snapshotBytes += JSON.stringify(snapshot).length
        snapshotCount++
        const received = performance.now()
        if (last) gaps.push(received - last)
        last = received
        count++
      })
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve)
        socket.once('connect_error', reject)
        socket.connect()
      })
      const response = await socket.timeout(3500).emitWithAck('match:enter', { matchId })
      assert.equal(response.ok, true, JSON.stringify(response))
      return { socket, frame: () => frame, count: () => count }
    })))
    await Promise.all(players.map(async ({ socket }) => {
      const response = await socket.timeout(3500).emitWithAck('room:ready', { ready: true })
      assert.equal(response.ok, true, JSON.stringify(response))
    }))
    const measure = performance.now() + duration
    const audience = rooms.flatMap(({ matchId, viewers }) => viewers.map(async ({ cookie }, index) => {
      await sleep(index * 85)
      const socket: Socket<ServerEvents, ClientEvents> = io(base, {
        autoConnect: false, reconnection: false, transports: ['websocket'], extraHeaders: { cookie }, timeout: 5000,
      })
      spectators.push(socket)
      let frames = 0
      let playing = 0
      let last = 0
      socket.on('disconnect', () => { if (performance.now() < measure) disconnects++ })
      socket.on('watch:update', (update) => {
        assert.equal(update.matchId, matchId)
        const frame = 'broadcast' in update ? update.broadcast.frame : update.frame
        assert.ok(frame.at <= Date.now() - 30_000 + 50, 'khung hình khán giả đến sớm hơn độ trễ')
        const received = performance.now()
        if (last) spectatorGaps.push(received - last)
        last = received
        frames++
        if (frame.phase === 'PLAYING') playing++
      })
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve)
        socket.once('connect_error', reject)
        socket.connect()
      })
      const start = performance.now()
      const reply = await socket.timeout(3500).emitWithAck('watch:join', { matchId })
      joinLatency.push(performance.now() - start)
      assert.ok(reply.ok, JSON.stringify(reply))
      assert.equal(reply.value.delay, 30)
      await sleep(Math.max(0, measure - performance.now()))
      return { frames, playing }
    }))
    let seq = 0
    const inputs = async () => {
      while (performance.now() < measure) {
        seq++
        for (const { socket, frame } of players) {
          const state = frame()
          if (state?.phase !== 'PLAYING') continue
          socket.emit('game:input', {
            seq, roundNumber: state.roundNumber, direction: directionNames[Math.floor(seq / 8) % directionNames.length],
          })
          if (seq % 8 === 0) {
            const start = performance.now()
            socket.timeout(2500).emit('clock:ping', (error) => {
              if (error) pingErrors++
              else latency.push(performance.now() - start)
            })
          }
        }
        await sleep(125)
      }
    }
    const [, views] = await Promise.all([inputs(), Promise.all(audience)])
    const report = {
      host: { os: platform(), release: release(), cpu: cpus()[0].model, logicalCpus: availableParallelism(), ramGiB: Math.round(totalmem() / 2 ** 30), node: process.version },
      durationSeconds: duration / 1000,
      rooms: roomCount,
      websocketPlayers: sockets.length,
      socketSpectators: spectators.length,
      disconnects, pingErrors,
      minPlayerSnapshots: Math.min(...players.map((player) => player.count())),
      minSpectatorPlayingFrames: Math.min(...views.map((viewer) => viewer.playing)),
      avgPlayingSnapshotBytes: Math.round(snapshotBytes / snapshotCount),
      rtt: stats(latency), snapshotGap: stats(gaps), spectatorJoin: stats(joinLatency), spectatorFrameGap: stats(spectatorGaps),
    }
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    assert.equal(report.disconnects + report.pingErrors, 0)
    assert.ok(report.minPlayerSnapshots >= 900)
    assert.ok(report.minSpectatorPlayingFrames >= 65)
    assert.ok(report.rtt.p95Ms <= 150 && report.snapshotGap.p95Ms <= 110 && report.spectatorJoin.p95Ms <= 250)
    // The feed keeps a frame every 250 ms, so the push cadence should stay close to that.
    assert.ok(report.spectatorFrameGap.p95Ms <= 400)
  } finally {
    for (const socket of [...sockets, ...spectators]) socket.disconnect()
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
  }
}

const temporary = mkdtempSync(join(tmpdir(), 'maze-duel-load-'))
try { await run(join(temporary, 'load.sqlite')) } finally { rmSync(temporary, { recursive: true, force: true }) }
