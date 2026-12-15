import { randomBytes, randomInt } from 'node:crypto'
import {
  advanceRound, countdownTicks, createRound, createTactics, defaultSeconds, diffFog, generateTacticalMaze, inputLeaseMs,
  projectRound, reconnectMs, remember, sides, startRound, tickMs,
} from '@maze-duel/core'
import type {
  ActionInput, AdminAction, Broadcast, Difficulty, Direction, FogWire, MoveInput, OfficialRoom, ReplayStatus, RoomPhase,
  RoomSnapshot, Round, Seat, Series, Session, Side, TacticalAction, ViewMode, WireFrame,
} from '@maze-duel/core'
import { broadcastFrame, publicLayout, ReplayRecorder } from './replays'
import type { FriendlyGame } from './friendly-store'

type Member = Seat & {
  token: string
  /** The signed-in account of a friendly player, for their history; null for guests. */
  accountId: string | null
  socketId: string | null
  disconnectedAt: number
  pauseUsed: boolean
  receivedSeq: number
  direction: Direction | null
  queued: Direction | null
  leaseUntil: number
  action: TacticalAction | undefined
  actionSeq: number
}
type Pause = { deadline: number; resumeAt: number | null }
export type PendingReview = { number: number; absent: Side[] }

function clearInput(member: Member) {
  member.direction = null
  member.queued = null
  member.leaseUntil = 0
  member.action = undefined
  member.ackSeq = member.receivedSeq
}

export class Room {
  readonly members: Record<Side, Member | null> = { blue: null, orange: null }
  revision = 0
  /** Client address that created a friendly room, used for the per-address room quota. */
  owner: string | null = null
  private touchedAt = 0
  private round: Round | null = null
  private number = 0
  private pause: Pause | null = null
  private organizerPaused = false
  private recording: ReplayRecorder | null = null
  private cancelled: RoomSnapshot['cancelled'] = null
  private review: PendingReview | null = null
  private friendlyLogged = 0
  private readonly explored = { blue: new Set<number>(), orange: new Set<number>() }
  /** The last fog each player was sent, so publishes only carry the cells that changed. */
  private readonly fogSent: Partial<Record<Side, { version: number; cells: string }>> = {}

  constructor(
    readonly code: string, readonly difficulty: Difficulty, readonly mode: ViewMode = 'full', readonly official?: OfficialRoom,
  ) {
    this.number = official?.series.games ?? 0
  }

  get pendingResult() {
    return this.official && this.round?.result && this.official.series.games < this.number
      ? { number: this.number, result: this.round.result } : null
  }

  /** A friendly game that ended and is not yet in the friendly history. */
  get pendingFriendly(): FriendlyGame | null {
    const result = this.round?.result
    if (this.official || !result || this.number <= this.friendlyLogged) return null
    const seat = (side: Side) => ({ name: this.members[side]?.name ?? (side === 'blue' ? 'Xanh' : 'Cam'), accountId: this.members[side]?.accountId ?? null })
    return { code: this.code, number: this.number, difficulty: this.difficulty, mode: this.mode, result,
      seats: { blue: seat('blue'), orange: seat('orange') } }
  }

  markFriendlyLogged(number: number) {
    this.friendlyLogged = Math.max(this.friendlyLogged, number)
  }

  /** An official game that timed out waiting for a reconnection and still has to be handed to the organizers. */
  get pendingReview() {
    return this.review
  }

  clearReview() {
    this.review = null
  }

  updateSeries(value: Series) {
    if (this.official) this.official.series = value
  }

  holdsOfficialSeat(accountId: string) {
    const official = this.official
    return official && (official.series.status === 'ready' || official.series.status === 'active') &&
      sides.some((side) => this.members[side] && official.seats[side].id === accountId)
  }

  get phase(): RoomPhase {
    if (this.cancelled) return 'CANCELLED'
    if (this.organizerPaused) return 'PAUSED'
    if (this.pause) return 'RECONNECTING'
    if (this.round) return this.round.phase
    if (this.official?.series.status === 'complete') return 'ROUND_END'
    return this.allConnected() ? 'READY' : 'WAITING'
  }

  /** Marks player activity: joining, reconnecting, changing Ready or playing. */
  touch(now: number) {
    this.touchedAt = Math.max(this.touchedAt, now)
  }

  /** How long the room has gone without a game running or a player acting in it. */
  idleFor(now: number) {
    return this.active() || this.touchedAt === 0 ? 0 : Math.max(0, now - this.touchedAt)
  }

  get empty() {
    return sides.every((side) => !this.members[side])
  }

  sideFor(socketId: string) {
    return sides.find((side) => this.members[side]?.socketId === socketId)
  }

  private allConnected() {
    return sides.every((side) => this.members[side]?.connected)
  }

  private active() {
    return this.round !== null && this.round.phase !== 'ROUND_END' && !this.cancelled
  }

  private session(side: Side, member: Member): Session {
    return { code: this.code, token: member.token, side }
  }

  private occupy(side: Side, name: string, socketId: string, accountId: string | null = null) {
    const member: Member = {
      name, accountId, token: randomBytes(32).toString('base64url'), socketId,
      connected: true, ready: false, disconnectedAt: 0, pauseUsed: false,
      receivedSeq: 0, ackSeq: 0, direction: null, queued: null, leaseUntil: 0,
      action: undefined, actionSeq: 0,
    }
    this.members[side] = member
    return this.session(side, member)
  }

  join(name: string, socketId: string, accountId: string | null = null): Session | null {
    const side = sides.find((candidate) => !this.members[candidate])
    if (this.official || !side || this.active()) return null
    this.round = null
    this.cancelled = null
    return this.occupy(side, name, socketId, accountId)
  }

  joinOfficial(accountId: string, socketId: string, now: number) {
    const side = sides.find((candidate) => this.official?.seats[candidate].id === accountId)
    if (!side || !this.official) return null
    const member = this.members[side]
    if (member) {
      const resumed = this.resume(member.token, socketId, now)
      if (resumed || this.active()) return resumed
    } else if (this.active()) return null
    return { session: this.occupy(side, this.official.seats[side].name, socketId, accountId), previousSocket: null }
  }

  resume(token: string, socketId: string, now: number) {
    const side = sides.find((candidate) => this.members[candidate]?.token === token)
    if (!side) return null
    const member = this.members[side]!
    if (!member.connected && (
      (!this.active() && now - member.disconnectedAt >= reconnectMs) ||
      (this.pause && this.pause.resumeAt === null && now >= this.pause.deadline)
    )) return null

    const previousSocket = member.socketId
    this.touch(now)
    member.connected = true
    member.socketId = socketId
    if (previousSocket !== socketId) {
      member.receivedSeq = 0
      member.actionSeq = 0
      clearInput(member)
    }
    if (this.pause && this.pause.resumeAt === null && this.allConnected()) {
      if (this.round?.phase === 'COUNTDOWN') {
        this.round = { ...this.round, tick: 0 }
        this.pause = null
      } else {
        this.pause.resumeAt = now + countdownTicks * tickMs
      }
    }
    return { session: this.session(side, member), previousSocket }
  }

  canReady(now: number) {
    const series = this.official?.series
    return !this.active() && this.allConnected() && !this.pendingResult && !this.review &&
      (!series || ((series.status === 'active' || series.status === 'ready') && (series.nextGameAt ?? 0) <= now))
  }

  setReady(side: Side, ready: boolean, now = Date.now()) {
    const member = this.members[side]
    if (!member?.connected || !this.canReady(now)) return false
    this.touch(now)
    member.ready = ready
    if (sides.every((candidate) => this.members[candidate]?.ready)) {
      const { maze, layout } = generateTacticalMaze(this.difficulty, randomInt(2 ** 32))
      this.number = this.official ? this.official.series.games + 1 : this.number + 1
      const board = this.number % 2 === 1 ? maze : {
        ...maze,
        starts: { blue: maze.starts.orange, orange: maze.starts.blue },
        keys: { blue: maze.keys.orange, orange: maze.keys.blue },
      }
      this.round = startRound(createRound(board, true, this.official?.roundSeconds ?? defaultSeconds,
        createTactics(layout, this.official?.tactics)))
      this.cancelled = null
      if (this.official) {
        this.recording = new ReplayRecorder(this.code, this.number, now, this.names(), this.round)
        this.recordState(now, true)
      }
      for (const candidate of sides) {
        const player = this.members[candidate]!
        clearInput(player)
        this.explored[candidate].clear()
        if (this.mode === 'fog') remember(this.round, candidate, this.explored[candidate])
      }
    }
    return true
  }

  disconnect(side: Side, now: number) {
    const member = this.members[side]!
    member.connected = false
    member.socketId = null
    member.disconnectedAt = now
    clearInput(member)
    if (this.organizerPaused) return
    if (!this.active()) {
      this.resetReady()
    } else if (!member.pauseUsed) {
      member.pauseUsed = true
      const currentDeadline = this.pause?.resumeAt === null ? this.pause.deadline : now + reconnectMs
      this.pause = { deadline: currentDeadline, resumeAt: null }
      for (const player of Object.values(this.members)) if (player) clearInput(player)
    }
    if (this.active() && this.pause?.resumeAt !== null && sides.every((candidate) => !this.members[candidate]?.connected)) {
      this.cancel('timeout')
    }
  }

  leave(side: Side) {
    this.members[side] = null
    if (this.active()) this.cancel('left')
    this.resetReady()
  }

  input(side: Side, input: MoveInput, now: number) {
    const member = this.members[side]
    if (!member?.connected || this.phase !== 'PLAYING' || input.roundNumber !== this.number ||
      input.seq <= member.receivedSeq) return
    if (input.direction !== null && input.direction !== member.direction) member.queued = input.direction
    member.receivedSeq = input.seq
    member.direction = input.direction
    member.leaseUntil = now + inputLeaseMs
  }

  action(side: Side, input: ActionInput) {
    const member = this.members[side]
    if (!member?.connected || this.phase !== 'PLAYING' || input.roundNumber !== this.number ||
      input.seq <= member.actionSeq) return
    member.actionSeq = input.seq
    member.action ??= input.action
  }

  private takeAction(side: Side) {
    const member = this.members[side]
    if (!member) return undefined
    const action = member.action
    member.action = undefined
    return action
  }

  private direction(side: Side, tick: number, now: number) {
    const member = this.members[side]
    if (!member?.connected) return undefined
    // The lease stops a key held by a client that went quiet. A tap already queued is one step the
    // player did ask for, so it survives a late tick (a busy event loop) instead of being dropped.
    if (now >= member.leaseUntil) member.direction = null
    const direction = member.direction ?? member.queued ?? undefined
    if (tick >= this.round!.players[side].nextMoveTick) member.queued = null
    member.ackSeq = member.receivedSeq
    return direction
  }

  private resetReady() {
    for (const member of Object.values(this.members)) {
      if (member) {
        member.ready = false
        member.pauseUsed = false
        clearInput(member)
      }
    }
  }

  private cancel(reason: NonNullable<RoomSnapshot['cancelled']>) {
    if (this.official && reason === 'timeout') {
      this.review = { number: this.number, absent: sides.filter((side) => !this.members[side]?.connected) }
    }
    this.cancelled = reason
    this.pause = null
    this.resetReady()
  }

  private names(): Broadcast['names'] {
    return {
      blue: this.official?.seats.blue.name ?? this.members.blue?.name ?? 'Xanh',
      orange: this.official?.seats.orange.name ?? this.members.orange?.name ?? 'Cam',
    }
  }

  broadcast(at: number): Broadcast | null {
    if (!this.round) return null
    return { roundNumber: this.number, layout: publicLayout(this.round), names: this.names(),
      frame: broadcastFrame(this.round, this.phase, at) }
  }

  operationState() {
    return {
      phase: this.phase, round: this.number, tick: this.round?.tick ?? null, hasRound: Boolean(this.round),
      connected: { blue: Boolean(this.members.blue?.connected), orange: Boolean(this.members.orange?.connected) },
    }
  }

  recordState(at: number, force = false) {
    if (this.round) this.recording?.capture(this.round, this.phase, at, force)
  }

  archive(status: ReplayStatus, at: number) {
    return this.recording?.archive(status, at)
  }

  get hasRecording() { return this.recording !== null }

  clearRecording() { this.recording = null }

  resumePhase(): RoomPhase {
    return this.round?.phase === 'COUNTDOWN' ? 'COUNTDOWN' : 'RECONNECTING'
  }

  administrative(kind: AdminAction['kind'], value: Series, now: number) {
    this.updateSeries(value)
    if (kind === 'pause') {
      this.organizerPaused = true
      this.pause = null
      for (const member of Object.values(this.members)) if (member) clearInput(member)
    } else if (kind === 'resume') {
      this.organizerPaused = false
      if (this.round?.phase === 'COUNTDOWN') this.round = { ...this.round, tick: 0 }
      else this.pause = { deadline: now, resumeAt: now + countdownTicks * tickMs }
    } else if (kind === 'restart' || kind === 'void' || kind === 'award') {
      this.organizerPaused = false
      this.pause = null
      this.cancelled = null
      this.review = null
      this.clearRecording()
      this.resetReady()
      if (kind === 'award' && this.round) this.round = { ...this.round, phase: 'ROUND_END', result: null }
      else {
        this.round = null
        this.number = value.games
      }
    }
    this.recordState(now, true)
  }

  advance(now: number) {
    let changed = false
    if (this.touchedAt === 0 || this.active()) this.touch(now)
    if (!this.active()) {
      for (const side of sides) {
        const member = this.members[side]
        if (member && !member.connected && now - member.disconnectedAt >= reconnectMs) {
          this.members[side] = null
          changed = true
        }
      }
      return changed
    }

    if (this.organizerPaused) return false
    if (this.pause) {
      if (this.pause.resumeAt === null && now >= this.pause.deadline) this.cancel('timeout')
      else if (this.pause.resumeAt !== null && now >= this.pause.resumeAt) this.pause = null
      this.recordState(now)
      return changed || !this.pause
    }

    const round = this.round!
    const actions = { blue: this.takeAction('blue'), orange: this.takeAction('orange') }
    const directions = round.phase === 'PLAYING' ? {
      blue: this.direction('blue', round.tick + 1, now),
      orange: this.direction('orange', round.tick + 1, now),
    } : {}
    if (round.phase === 'PLAYING') this.recording?.input(round.tick + 1, directions, actions)
    this.round = advanceRound(round, directions, actions)
    if (this.mode === 'fog') {
      for (const side of sides) {
        if (round.players[side].position !== this.round.players[side].position) remember(this.round, side, this.explored[side])
      }
    }
    if (this.round.phase === 'ROUND_END') this.resetReady()
    this.recordState(now)
    return true
  }

  /**
   * `fog: 'delta'` is for the ordered stream of publishes to a connected player; every other reply carries the
   * whole fog so the client can start over from it.
   */
  private wireFog(viewer: Side, view: { size: number; cells: string }, full: boolean): FogWire {
    const last = this.fogSent[viewer]
    if (last?.cells === view.cells) return full ? { size: view.size, version: last.version, cells: last.cells } : { size: view.size, version: last.version }
    const version = (last?.version ?? 0) + 1
    const changes = !full && last ? diffFog(last.cells, view.cells) : null
    this.fogSent[viewer] = { version, cells: view.cells }
    return changes && last ? { size: view.size, version, from: last.version, changes } : { size: view.size, version, cells: view.cells }
  }

  snapshot(now: number, includeLayout = false, viewer: Side = 'blue', fog: 'full' | 'delta' = 'full'): RoomSnapshot {
    const seat = (side: Side): Seat | null => {
      const member = this.members[side]
      return member && {
        name: member.name, connected: member.connected, ready: member.ready, ...(side === viewer && { ackSeq: member.ackSeq }),
      }
    }
    const projected = this.round && projectRound(this.round, viewer, this.mode, this.explored[viewer])
    let frame: WireFrame | null = null
    if (projected) {
      const { fog: view, ...rest } = projected
      frame = view ? { ...rest, fog: this.wireFog(viewer, view, fog === 'full') } : rest
    }
    const maze = this.round?.maze
    return {
      code: this.code, difficulty: this.difficulty, mode: this.mode, phase: this.phase, revision: this.revision,
      seats: { blue: seat('blue'), orange: seat('orange') }, roundNumber: this.number,
      serverTime: now, round: frame, reconnectDeadline: this.pause?.deadline ?? null,
      resumeAt: this.pause?.resumeAt ?? null, cancelled: this.cancelled,
      ...(this.official && { official: this.official.series }),
      ...(includeLayout && this.mode === 'full' && maze && {
        layout: { size: maze.size, cells: maze.cells, keys: maze.keys, starts: maze.starts, exit: maze.exit },
      }),
    }
  }
}
