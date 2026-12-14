import type { Account, AdminRequest, OperationsView, RoomPhase, SpectatorView, Stage, WatchUpdate } from '@maze-duel/core'
import type { Room } from './room'
import { SpectatorBuffer } from './replays'
import { TournamentError } from './tournament-store'
import type { TournamentStore } from './tournament-store'

export const operationTime = () => Math.floor(performance.timeOrigin + performance.now())
const fail = (message: string): never => { throw new TournamentError(409, message) }
const labels: Record<Stage, string> = {
  qualifier: 'Sơ loại', round32: 'Vòng 1/16', round16: 'Vòng 1/8', quarter: 'Tứ kết',
  semi: 'Bán kết', final: 'Chung kết', bronze: 'Tranh hạng ba',
}
const csvCell = (value: string | number | null) => {
  const raw = String(value ?? '')
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\n\r]/u.test(raw) ? "'" + raw : raw
  return '"' + safe.replaceAll('"', '""') + '"'
}

/** Where spectator frames go; the socket server provides it. */
export type Audience = {
  has(matchId: string): boolean
  send(matchId: string, update: WatchUpdate): void
  close(matchId: string, message: string): void
}

export class Administration {
  private readonly feed = new SpectatorBuffer()
  private readonly broadcastEnabled = new Map<string, boolean>()
  /** Matches with spectators, with the delay and the last frame pushed to them. */
  private readonly watching = new Map<string, { delay: number; round: number | null; at: number | null }>()
  private pruneAt = 0
  audience?: Audience

  constructor(
    readonly store: TournamentStore, private readonly rooms: Map<string, Room>,
    private readonly publish: (room: Room, options?: { reliable?: boolean }) => void,
    private readonly dropRoom: (id: string) => void,
  ) {}

  capture(room: Room, time: number, force = false) {
    const id = room.official?.tournamentId
    if (!id) return
    if (!this.broadcastEnabled.has(id)) this.broadcastEnabled.set(id, this.store.settings(id).operations.spectatorEnabled)
    if (this.broadcastEnabled.get(id)) this.feed.capture(room.code, time, () => room.broadcast(time), force)
  }

  prune(time: number) {
    if (time < this.pruneAt) return
    this.feed.prune(time)
    this.pruneAt = time + 2000
  }

  watch(matchId: string, user: Account, time: number): SpectatorView {
    const delay = this.store.watch(matchId, user.id)
    return { delay, broadcast: this.feed.delayed(matchId, time, delay) }
  }

  /** Checks access like `watch` and starts pushing this match's delayed frames to its audience. */
  join(matchId: string, user: Account, time: number): SpectatorView {
    const view = this.watch(matchId, user, time)
    const state = this.watching.get(matchId)
    if (state) state.delay = view.delay
    else this.watching.set(matchId, { delay: view.delay, round: view.broadcast?.roundNumber ?? null, at: view.broadcast?.frame.at ?? null })
    return view
  }

  /** Sends every audience the newest frame that is old enough for its delay, once. */
  pump(time: number) {
    const audience = this.audience
    if (!audience) return
    for (const [matchId, state] of this.watching) {
      if (!audience.has(matchId)) {
        this.watching.delete(matchId)
        continue
      }
      const next = this.feed.delayed(matchId, time, state.delay)
      if (!next || next.frame.at === state.at) continue
      audience.send(matchId, state.round === next.roundNumber
        ? { matchId, roundNumber: next.roundNumber, frame: next.frame } : { matchId, broadcast: next })
      state.round = next.roundNumber
      state.at = next.frame.at
    }
  }

  status(eventId: string, time: number): OperationsView {
    const { operations, ...meta } = this.store.settings(eventId)
    const event = this.store.detail(eventId, null, time)
    return {
      ...meta, ...operations, status: event.status,
      matches: event.matches.map((match) => ({
        ...match, live: this.rooms.get(match.matchId)?.operationState() ?? null, replays: this.store.replayList(match.matchId).length,
      })),
    }
  }

  settings(eventId: string, next: Parameters<TournamentStore['changeSettings']>[1], actor: Account, reason: string, time: number) {
    this.store.changeSettings(eventId, next, actor, reason, time)
    this.broadcastEnabled.set(eventId, next.operations.spectatorEnabled)
    for (const { matchId } of this.store.detail(eventId, null, time).matches) {
      const state = this.watching.get(matchId)
      if (next.operations.spectatorEnabled) {
        if (state) state.delay = next.operations.spectatorDelay
        continue
      }
      this.feed.clear(matchId)
      if (!state) continue
      this.watching.delete(matchId)
      this.audience?.close(matchId, 'Giải đã tắt chế độ khán giả.')
    }
  }

  control(matchId: string, actor: Account, event: AdminRequest, time: number) {
    const room = this.rooms.get(matchId)
    const disconnected = this.store.series(matchId).review === 'disconnect'
    const before = room?.operationState() ?? null
    const running = before?.phase === 'PLAYING' || before?.phase === 'COUNTDOWN' || before?.phase === 'RECONNECTING' || before?.phase === 'PAUSED'
    const targets: Partial<Record<AdminRequest['kind'], RoomPhase>> = {
      pause: 'PAUSED', resume: room?.resumePhase(), restart: before?.connected.blue && before.connected.orange ? 'READY' : 'WAITING',
      award: 'ROUND_END', void: before?.connected.blue && before.connected.orange ? 'READY' : 'WAITING',
    }
    const replay = event.kind === 'restart' || event.kind === 'award' ? room?.archive('aborted', time) : undefined
    const after = before && {
      ...before, phase: targets[event.kind] ?? before.phase,
      ...(event.kind === 'restart' || event.kind === 'void' ? { tick: null, hasRound: false } : {}),
      ...(event.kind === 'resume' && targets.resume === 'COUNTDOWN' ? { tick: 0 } : {}),
    }
    const changed = this.store.admin(matchId, actor, event, time, {
      before, after,
      replay,
      validate() {
        if (room?.pendingResult || room?.pendingReview) fail('Máy chủ đang ghi kết quả ván. Hãy thử lại sau.')
        if (event.kind === 'pause' && (!running || before?.phase === 'PAUSED')) fail('Chỉ tạm dừng khi ván đang diễn ra.')
        if (event.kind === 'resume' && (before?.phase !== 'PAUSED' || !before.connected.blue || !before.connected.orange)) {
          fail('Cần ván đang tạm dừng và cả hai người đã kết nối lại.')
        }
        if (event.kind === 'restart' && !disconnected && (!before?.hasRound || (!running && before.phase !== 'CANCELLED'))) {
          fail('Chỉ đấu lại ván đang diễn ra hoặc đã hủy do sự cố.')
        }
        if (event.kind === 'void' && running) fail('Cần kết thúc hoặc hủy ván đang diễn ra trước khi sửa kết quả đã ghi.')
      },
    })
    if (changed.duplicate) return
    for (const id of changed.invalidate) {
      this.feed.clear(id)
      this.dropRoom(id)
    }
    if (room) {
      room.administrative(event.kind, changed.series, time)
      this.publish(room, { reliable: true })
    }
  }

  csv(id: string, time: number) {
    const event = this.store.detail(id, null, time)
    const rows: (string | number | null)[][] = [[
      'Loại', 'Giải', 'Vòng', 'Trận', 'Thể thức', 'Trạng thái', 'Xanh', 'Cam',
      'Ván thắng xanh', 'Ván thắng cam', 'Ván hòa', 'Người thắng', 'Lịch UTC', 'Hạng', 'Người nhận giải',
    ]]
    for (const match of event.matches) {
      rows.push(['Trận', event.title, labels[match.stage], match.stage === 'bronze' ? 1 : match.number + 1, 'BO' + match.bestOf,
        match.status, match.blue?.name ?? null, match.orange?.name ?? null, match.score.blue, match.score.orange, match.draws,
        match.winner ? match[match.winner]?.name ?? null : null, match.scheduledAt === null ? null : new Date(match.scheduledAt).toISOString(),
        null, null])
    }
    for (const award of event.awards) {
      rows.push(['Trao giải', event.title, null, null, null, null, null, null, null, null, null, null, null, award.rank, award.player.name])
    }
    return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
  }
}
