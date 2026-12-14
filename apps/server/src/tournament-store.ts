import { randomInt, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { gzipSync, gunzipSync } from 'node:zlib'
import { isDeepStrictEqual } from 'node:util'
import { breakMs, buildBracket, defaultSeconds, defaultSpectatorDelay, tacticalDefaults, winTarget } from '@maze-duel/core'
import type {
  Account, AdminRequest, AuditRecord, Award, BestOf, EventOperations, MatchStatus, MatchView, OfficialRoom, PlayerRef,
  Registration, RegistrationStatus, ReplayStatus, ReplaySummary, ReplayView, ReviewReason, RoundResult, Series, Side, Stage, TournamentSettings,
  TournamentStatus, TournamentSummary, TournamentView,
} from '@maze-duel/core'
import { transaction } from './database'
import { encodeReplay, rebuildFrames, ReplayMismatch } from './replays'
import type { ReplayArchive, ReplayTrace } from './replays'

type EventRow = Omit<TournamentSettings, 'formats' | 'maxDraws'> & {
  id: string; status: TournamentStatus; formats: string; max_draws: number; operations: string
}
type MatchRow = {
  id: string; tournament_id: string; stage: Stage; round: number; number: number; best_of: BestOf;
  blue_id: string | null; orange_id: string | null; winner_id: string | null; status: MatchStatus;
  blue_wins: number; orange_wins: number; draws: number; games: number; scheduled_at: number | null; next_game_at: number | null;
  extra_draws: number; decision: 'absence' | 'technical' | 'draw' | null; review_reason: ReviewReason | null;
}

export class TournamentError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}
const missing = () => new TournamentError(404, 'Không tìm thấy giải hoặc trận đấu.')
const locked = () => new TournamentError(409, 'Danh sách thi đấu đã khóa sau khi bốc thăm.')
const playable = (status: MatchStatus) => status === 'ready' || status === 'active'
export const operationDefaults: EventOperations = {
  spectatorEnabled: true, spectatorDelay: defaultSpectatorDelay, roundSeconds: defaultSeconds, tactics: tacticalDefaults, stageModes: {},
}
type Settings = Pick<TournamentSettings, 'title' | 'difficulty' | 'mode'> & { operations: EventOperations }
type SettingsActor = Pick<Account, 'id'>
type AuditInput = {
  tournamentId: string; matchId?: string; actor?: string; requestId?: string; time: number; action: string; reason: string;
  before: unknown; after: unknown
}

function series(match: MatchRow): Series {
  return {
    matchId: match.id, bestOf: match.best_of, status: match.status,
    score: { blue: match.blue_wins, orange: match.orange_wins },
    games: match.games, draws: match.draws, nextGameAt: match.next_game_at,
    winner: match.winner_id ? match.winner_id === match.blue_id ? 'blue' : 'orange' : null,
    review: match.status === 'review' ? match.review_reason ?? 'draws' : null,
  }
}

export class TournamentStore {
  constructor(readonly db: DatabaseSync) {}

  private event(id: string) {
    const row = this.db.prepare('SELECT * FROM tournaments WHERE id=?').get(id) as EventRow | undefined
    if (!row) throw missing()
    return row
  }
  private match(id: string) {
    const row = this.db.prepare('SELECT * FROM matches WHERE id=?').get(id) as MatchRow | undefined
    if (!row) throw missing()
    return row
  }
  series(id: string): Series {
    return series(this.match(id))
  }

  private matches(id: string) {
    return this.db.prepare('SELECT * FROM matches WHERE tournament_id=? ORDER BY round, number').all(id) as MatchRow[]
  }
  private roster(id: string) {
    return this.db.prepare(`SELECT u.id, u.name, u.email, r.status, r.seed FROM registrations r
      JOIN users u ON u.id=r.user_id WHERE r.tournament_id=? ORDER BY u.name COLLATE NOCASE, u.id`).all(id) as Registration[]
  }

  private summary(event: EventRow, roster: Registration[]): TournamentSummary {
    const { id, title, status, difficulty, mode } = event
    return {
      id, title, status, difficulty, mode, formats: JSON.parse(event.formats), maxDraws: event.max_draws,
      registered: roster.length, approved: roster.filter((player) => player.status === 'approved').length,
    }
  }
  list() {
    const events = this.db.prepare('SELECT * FROM tournaments ORDER BY created_at DESC, id').all() as EventRow[]
    return events.map((event) => this.summary(event, this.roster(event.id)))
  }

  create(data: TournamentSettings, now: number) {
    const id = randomUUID()
    this.db.prepare(`INSERT INTO tournaments (id,title,difficulty,mode,formats,max_draws,created_at,status)
      VALUES (?,?,?,?,?,?,?,'open')`).run(id, data.title, data.difficulty, data.mode, JSON.stringify(data.formats), data.maxDraws, now)
    return id
  }

  detail(id: string, account: Pick<Account, 'id' | 'role'> | null, now: number): TournamentView {
    const event = this.event(id)
    const roster = this.roster(id)
    const matches = this.matches(id)
    const registration = roster.find((entry) => entry.id === account?.id)?.status ?? null
    const operation = this.operationSettings(event)
    const references = new Map(roster.map(({ id, name }) => [id, { id, name }]))
    const player = (userId: string | null) => userId ? references.get(userId) ?? null : null
    const output: MatchView[] = matches.map((match) => ({
      ...series(match), stage: match.stage, round: match.round, number: match.number, scheduledAt: match.scheduled_at,
      blue: player(match.blue_id), orange: player(match.orange_id),
      canEnter: registration === 'approved' && playable(match.status) &&
        (match.blue_id === account?.id || match.orange_id === account?.id) &&
        (match.scheduled_at === null || match.scheduled_at <= now),
      canWatch: operation.spectatorEnabled && (match.status === 'active' || match.status === 'complete' || match.status === 'review') &&
        (match.status === 'complete' || (match.blue_id !== account?.id && match.orange_id !== account?.id)),
    }))
    return {
      ...this.summary(event, roster), registration, matches: output,
      roster: account?.role === 'organizer' ? roster : [],
      awards: event.status === 'complete' ? this.awards(matches, player) : [],
    }
  }

  private awards(matches: MatchRow[], player: (id: string | null) => PlayerRef | null): Award[] {
    const final = matches.find((match) => match.stage === 'final')!
    const third = matches.find((match) => match.stage === 'bronze')
    const loser = (match: MatchRow) => match.winner_id === match.blue_id ? match.orange_id : match.blue_id
    // A three-player bracket has exactly one contested semifinal.
    const onlySemi = matches.find((match) => match.stage === 'semi' && match.status === 'complete')
    const ids = [final.winner_id, loser(final), third ? third.winner_id : onlySemi ? loser(onlySemi) : null]
    return ([1, 2, 3] as const).flatMap((rank) => {
      const entrant = player(ids[rank - 1])
      return entrant ? [{ rank, player: entrant }] : []
    })
  }

  register(id: string, accountId: string) {
    transaction(this.db, () => {
      if (this.event(id).status !== 'open') throw locked()
      this.db.prepare(`INSERT INTO registrations(tournament_id,user_id,status) VALUES (?,?,'pending')
        ON CONFLICT(tournament_id,user_id) DO NOTHING`).run(id, accountId)
    })
  }

  /** A player leaves a tournament before the draw, whatever the organizers had decided. */
  withdraw(id: string, accountId: string, time = Date.now()) {
    transaction(this.db, () => {
      if (this.event(id).status !== 'open') throw locked()
      const previous = this.roster(id).find((player) => player.id === accountId)
      if (!previous) throw new TournamentError(404, 'Bạn chưa đăng ký giải này.')
      this.db.prepare('DELETE FROM registrations WHERE tournament_id=? AND user_id=?').run(id, accountId)
      this.audit({ tournamentId: id, actor: accountId, time, action: 'withdrawal', reason: `${previous.name} rút đăng ký`,
        before: { userId: accountId, status: previous.status, seed: previous.seed }, after: null })
    })
  }

  /** Changes the name, map, view or match formats of a tournament that has not been drawn yet. */
  edit(id: string, next: TournamentSettings, actor: SettingsActor, time: number) {
    transaction(this.db, () => {
      const event = this.event(id)
      if (event.status !== 'open') throw new TournamentError(409, 'Giải đã bốc thăm nên không sửa được thể thức.')
      const { id: _id, status: _status, approved: _approved, registered: _registered, ...before } = this.summary(event, [])
      if (isDeepStrictEqual(before, next)) return
      this.db.prepare('UPDATE tournaments SET title=?,difficulty=?,mode=?,formats=?,max_draws=? WHERE id=?')
        .run(next.title, next.difficulty, next.mode, JSON.stringify(next.formats), next.maxDraws, id)
      this.audit({ tournamentId: id, actor: actor.id, time, action: 'edit', reason: 'Sửa thông tin giải trước bốc thăm', before, after: next })
    })
  }

  /** Removes a tournament that has not been drawn, with its registrations and log. Drawn tournaments are kept as records. */
  remove(id: string) {
    transaction(this.db, () => {
      if (this.event(id).status !== 'open') throw new TournamentError(409, 'Chỉ xóa được giải chưa bốc thăm.')
      this.db.prepare('DELETE FROM audit_log WHERE tournament_id=?').run(id)
      this.db.prepare('DELETE FROM registrations WHERE tournament_id=?').run(id)
      this.db.prepare('DELETE FROM tournaments WHERE id=?').run(id)
    })
  }

  decide(id: string, userId: string, status: Exclude<RegistrationStatus, 'pending'>, seed: number | null,
    actor?: string, time = Date.now()) {
    transaction(this.db, () => {
      if (this.event(id).status !== 'open') throw locked()
      const previous = this.roster(id).find((player) => player.id === userId)
      if (status === 'approved') {
        const others = this.db.prepare(`SELECT count(*) AS n FROM registrations
          WHERE tournament_id=? AND status='approved' AND user_id<>?`).get(id, userId)
        if (Number(others?.n) >= 50) throw new TournamentError(409, 'Giải đã đủ 50 người được duyệt.')
        if (seed !== null && this.db.prepare(`SELECT 1 FROM registrations
          WHERE tournament_id=? AND status='approved' AND seed=? AND user_id<>?`).get(id, seed, userId)) {
          throw new TournamentError(409, 'Số hạt giống đã được sử dụng.')
        }
      }
      const result = this.db.prepare('UPDATE registrations SET status=?, seed=? WHERE tournament_id=? AND user_id=?')
        .run(status, status === 'approved' ? seed : null, id, userId)
      if (!result.changes || !previous) throw new TournamentError(404, 'Không tìm thấy đăng ký.')
      const next = { status, seed: status === 'approved' ? seed : null }
      if (actor && (previous.status !== next.status || previous.seed !== next.seed)) {
        this.audit({ tournamentId: id, actor, time, action: 'registration',
          reason: `${status === 'approved' ? 'Duyệt' : 'Từ chối'} đăng ký của ${previous.name}`,
          before: { userId, status: previous.status, seed: previous.seed }, after: { userId, ...next } })
      }
    })
  }

  draw(id: string, shuffle = true, actor?: string, time = Date.now()) {
    transaction(this.db, () => {
      const event = this.event(id)
      if (event.status !== 'open') throw locked()
      const approved = this.roster(id).filter((player) => player.status === 'approved')
      if (approved.length < 2 || approved.length > 50) throw new TournamentError(409, 'Cần duyệt từ 2 đến 50 người để bốc thăm.')
      const seeded = approved.filter((player) => player.seed !== null).sort((a, b) => a.seed! - b.seed!)
      const pool = approved.filter((player) => player.seed === null)
      if (shuffle) {
        for (let i = pool.length - 1; i > 0; i--) {
          const j = randomInt(i + 1)
          const swap = pool[i]
          pool[i] = pool[j]
          pool[j] = swap
        }
      }
      const slots = buildBracket([...seeded, ...pool].map((player) => player.id))
      const formats = JSON.parse(event.formats) as TournamentSettings['formats']
      const insert = this.db.prepare(`INSERT INTO matches
        (id,tournament_id,stage,round,number,best_of,blue_id,orange_id,status,winner_id) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      for (const slot of slots) {
        const status = slot.blue && slot.orange ? 'ready' : slot.blue || slot.orange ? 'bye' : 'pending'
        insert.run(randomUUID(), id, slot.stage, slot.round, slot.number, formats[slot.stage], slot.blue, slot.orange,
          status, status === 'bye' ? slot.blue ?? slot.orange : null)
      }
      for (const match of this.matches(id)) {
        if (match.status === 'bye') this.advanceWinner(match, match.winner_id!)
      }
      this.db.prepare("UPDATE tournaments SET status='running' WHERE id=?").run(id)
      if (actor) this.audit({ tournamentId: id, actor, time, action: 'draw', reason: 'Bốc thăm và phân suất miễn đấu',
        before: { status: event.status, approved: approved.map(({ id, seed }) => ({ id, seed })) },
        after: { status: 'running', matches: this.matches(id) } })
    })
  }

  schedule(id: string, when: number | null, actor?: string, time = Date.now()) {
    transaction(this.db, () => {
      const match = this.match(id)
      if (match.status !== 'pending' && match.status !== 'ready') {
        throw new TournamentError(409, 'Chỉ có thể đổi lịch trước khi trận bắt đầu.')
      }
      this.db.prepare('UPDATE matches SET scheduled_at=? WHERE id=?').run(when, id)
      if (actor && match.scheduled_at !== when) {
        this.audit({ tournamentId: match.tournament_id, matchId: id, actor, time, action: 'schedule',
          reason: when === null ? 'Bỏ giờ thi đấu' : 'Đặt giờ thi đấu',
          before: { scheduledAt: match.scheduled_at }, after: { scheduledAt: when } })
      }
    })
  }

  room(id: string, accountId: string, now: number): OfficialRoom {
    const match = this.match(id)
    if (match.blue_id !== accountId && match.orange_id !== accountId) {
      throw new TournamentError(403, 'Tài khoản không được xếp vào trận này.')
    }
    if (!playable(match.status) || !match.blue_id || !match.orange_id) {
      throw new TournamentError(409, 'Trận đấu chưa mở hoặc đã kết thúc.')
    }
    if (match.scheduled_at !== null && match.scheduled_at > now) {
      throw new TournamentError(425, 'Chưa đến giờ thi đấu.')
    }
    const event = this.event(match.tournament_id)
    const operation = this.operationSettings(event)
    const roster = this.roster(event.id)
    const seat = (id: string): PlayerRef => {
      const player = roster.find((entry) => entry.id === id && entry.status === 'approved')
      if (!player) throw new TournamentError(403, 'Tài khoản chưa được duyệt.')
      return { id: player.id, name: player.name }
    }
    return { series: series(match), tournamentId: event.id, seats: { blue: seat(match.blue_id), orange: seat(match.orange_id) },
      difficulty: event.difficulty, mode: operation.stageModes[match.stage] ?? event.mode,
      roundSeconds: operation.roundSeconds, tactics: operation.tactics }
  }

  begin(id: string, accountId: string, now: number) {
    const official = this.room(id, accountId, now)
    if (official.series.nextGameAt !== null && official.series.nextGameAt > now) {
      throw new TournamentError(409, 'Ván kế tiếp đang trong giờ nghỉ.')
    }
    this.db.prepare("UPDATE matches SET status='active' WHERE id=? AND status='ready'").run(id)
    return { ...official.series, status: 'active' as const }
  }

  private place(id: string, round: number, number: number, side: Side, userId: string) {
    const col = side === 'blue' ? 'blue_id' : 'orange_id'
    const other = side === 'blue' ? 'orange_id' : 'blue_id'
    const update = this.db.prepare(`UPDATE matches SET ${col}=?, status=CASE WHEN ${other} IS NULL THEN 'pending' ELSE 'ready' END
      WHERE tournament_id=? AND round=? AND number=? AND ${col} IS NULL AND status='pending'`)
      .run(userId, id, round, number)
    if (!update.changes) throw new Error('Không thể điền ghế ở vòng tiếp theo.')
  }

  private advanceWinner(match: MatchRow, winner: string) {
    if (match.stage === 'final' || match.stage === 'bronze') return
    this.place(match.tournament_id, match.round + 1, Math.floor(match.number / 2), match.number % 2 === 0 ? 'blue' : 'orange', winner)
    if (match.stage === 'semi' && match.blue_id && match.orange_id) {
      const medal = this.db.prepare("SELECT 1 FROM matches WHERE tournament_id=? AND stage='bronze'").get(match.tournament_id)
      if (medal) this.place(match.tournament_id, match.round + 1, 1,
        match.number % 2 === 0 ? 'blue' : 'orange', winner === match.blue_id ? match.orange_id : match.blue_id)
    }
  }

  recordRound(id: string, number: number, result: RoundResult, now: number, replay?: ReplayArchive): Series {
    return transaction(this.db, () => {
      const match = this.match(id)
      const duplicate = this.db.prepare('SELECT winner,reason FROM game_rounds WHERE match_id=? AND number=?').get(id, number)
      if (duplicate) {
        if (duplicate.winner !== result.winner || duplicate.reason !== result.reason) {
          throw new TournamentError(409, 'Kết quả ván đã được ghi với dữ liệu khác.')
        }
        return series(match)
      }
      if (match.status !== 'active' || number !== match.games + 1 || !match.blue_id || !match.orange_id) {
        throw new TournamentError(409, 'Kết quả không khớp ván đang thi đấu.')
      }
      const event = this.event(match.tournament_id)
      const blue = match.blue_wins + Number(result.winner === 'blue')
      const orange = match.orange_wins + Number(result.winner === 'orange')
      const draws = match.draws + Number(result.winner === null)
      const target = winTarget(match.best_of)
      const winner = blue >= target ? match.blue_id : orange >= target ? match.orange_id : null
      const status = winner ? 'complete' : draws >= event.max_draws + match.extra_draws ? 'review' : 'active'
      const before = { match, downstream: this.feeds(match).map(({ target }) => target) }
      this.db.prepare('INSERT INTO game_rounds(match_id,number,winner,reason,finished_at) VALUES (?,?,?,?,?)')
        .run(id, number, result.winner, result.reason, now)
      this.db.prepare(`UPDATE matches SET blue_wins=?,orange_wins=?,draws=?,games=?,winner_id=?,status=?,next_game_at=?,review_reason=?
        WHERE id=?`).run(blue, orange, draws, number, winner, status, status === 'active' ? now + breakMs : null,
        status === 'review' ? 'draws' : null, id)
      if (replay) this.saveReplay(replay)
      if (winner) {
        this.advanceWinner(match, winner)
        this.refreshCompletion(match.tournament_id)
      }
      const after = this.match(id)
      this.audit({ tournamentId: match.tournament_id, matchId: id, time: now, action: 'round-result', reason: result.reason,
        before, after: { match: after, game: { number, ...result }, downstream: this.feeds(after).map(({ target }) => target) } })
      return series(after)
    })
  }

  /**
   * An official game whose reconnection window ran out is not replayed automatically.
   * The match waits for an organizer, who may restart the game or award the match.
   */
  flagDisconnect(
    id: string, number: number, absent: readonly Side[], now: number, replay?: ReplayArchive, replayId = replay?.view.id ?? null,
  ): Series {
    return transaction(this.db, () => {
      const match = this.match(id)
      if (match.status === 'review' && match.review_reason === 'disconnect' && number === match.games + 1) return series(match)
      if (match.status !== 'active' || number !== match.games + 1) {
        throw new TournamentError(409, 'Ván hết hạn kết nối lại không còn là ván đang thi đấu.')
      }
      this.db.prepare("UPDATE matches SET status='review',review_reason='disconnect',next_game_at=NULL WHERE id=?").run(id)
      if (replay) this.saveReplay(replay)
      const after = this.match(id)
      const names = absent.map((side) => side === 'blue' ? 'xanh' : 'cam').join(' và ')
      this.audit({ tournamentId: match.tournament_id, matchId: id, time: now, action: 'reconnect-timeout',
        reason: `Ván ${number}: ghế ${names || 'không xác định'} không kết nối lại trước hạn`,
        before: { match }, after: { match: after, game: { number, absent }, replayId } })
      return series(after)
    })
  }

  private operationSettings(event: EventRow): EventOperations {
    return { ...operationDefaults, ...JSON.parse(event.operations) }
  }

  settings(id: string): Settings {
    const event = this.event(id)
    return { title: event.title, mode: event.mode, difficulty: event.difficulty, operations: this.operationSettings(event) }
  }

  changeSettings(id: string, next: Settings, actor: SettingsActor, reason: string, time: number) {
    return transaction(this.db, () => {
      const event = this.event(id)
      const before = this.settings(id)
      const gameSettings = (value: Settings) => [
        value.mode, value.difficulty, value.operations.roundSeconds, value.operations.tactics, value.operations.stageModes,
      ]
      if (event.status !== 'open' && !isDeepStrictEqual(gameSettings(before), gameSettings(next))) {
        throw new TournamentError(409, 'Luật thi đấu đã khóa sau bốc thăm. Có thể đổi tên giải và cài đặt khán giả.')
      }
      this.db.prepare('UPDATE tournaments SET title=?,difficulty=?,mode=?,operations=? WHERE id=?')
        .run(next.title, next.difficulty, next.mode, JSON.stringify(next.operations), id)
      this.audit({ tournamentId: id, actor: actor.id, time, action: 'settings', reason, before, after: next })
    })
  }

  watch(id: string, accountId: string) {
    const match = this.match(id)
    const settings = this.operationSettings(this.event(match.tournament_id))
    if (!settings.spectatorEnabled) throw new TournamentError(403, 'Giải đã tắt chế độ khán giả.')
    if (match.status !== 'complete' && (match.blue_id === accountId || match.orange_id === accountId)) {
      throw new TournamentError(403, 'Người đang được xếp trận có thể xem sau khi trận kết thúc.')
    }
    return settings.spectatorDelay
  }

  replayList(id: string): ReplaySummary[] {
    this.match(id)
    return this.db.prepare(`SELECT id,round_number AS roundNumber,started_at AS startedAt,duration,status
      FROM replays WHERE match_id=? ORDER BY started_at DESC, id`).all(id) as ReplaySummary[]
  }

  /**
   * Replays stored before the trace-only format carry their frames; newer ones are played again from
   * the trace. A trace that no longer reproduces its own end state is reported instead of shown wrong.
   */
  replay(id: string): ReplayView {
    const found = this.db.prepare('SELECT payload,trace,status FROM replays WHERE id=?').get(id)
    if (!found) throw new TournamentError(404, 'Không tìm thấy bản phát lại.')
    const view = JSON.parse(gunzipSync(found.payload as Uint8Array).toString('utf8')) as Omit<ReplayView, 'frames'> & { frames?: ReplayView['frames'] }
    if (view.frames) return { ...view, frames: view.frames, status: found.status as ReplayStatus }
    const trace = JSON.parse(gunzipSync(found.trace as Uint8Array).toString('utf8')) as ReplayTrace
    try {
      return { ...view, frames: rebuildFrames(view.layout, trace, view.startedAt + view.duration), status: found.status as ReplayStatus }
    } catch (error) {
      if (!(error instanceof ReplayMismatch)) throw error
      throw new TournamentError(409, `Không dựng lại được bản phát lại: ${error.message} Dữ liệu kỹ thuật vẫn tải được.`)
    }
  }

  replayTrace(id: string) {
    const found = this.db.prepare('SELECT match_id,round_number,status,trace FROM replays WHERE id=?').get(id)
    if (!found) throw new TournamentError(404, 'Không tìm thấy bản phát lại.')
    return { matchId: found.match_id, roundNumber: found.round_number, status: found.status,
      ...JSON.parse(gunzipSync(found.trace as Uint8Array).toString('utf8')) }
  }

  /** Compresses and stores a replay in one synchronous step. The game loop uses ReplayWriter instead. */
  saveReplay(record: ReplayArchive) {
    const encoded = encodeReplay(record)
    this.insertReplay(record.view, gzipSync(encoded.payload), gzipSync(encoded.trace))
  }

  /**
   * Stores an already compressed replay. A finished game whose result was voided before the replay
   * reached the database is stored as voided, as if it had been saved together with the result.
   */
  insertReplay(view: ReplayArchive['view'], payload: Uint8Array, trace: Uint8Array) {
    const voided = view.status === 'finished' &&
      !this.db.prepare('SELECT 1 FROM game_rounds WHERE match_id=? AND number=?').get(view.matchId, view.roundNumber)
    this.db.prepare(`INSERT INTO replays(id,match_id,round_number,started_at,duration,status,payload,trace)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(view.id, view.matchId, view.roundNumber,
      view.startedAt, view.duration, voided ? 'voided' : view.status, payload, trace)
  }

  private audit(input: AuditInput) {
    this.db.prepare(`INSERT INTO audit_log(request_id,tournament_id,match_id,actor_id,time,action,reason,before_json,after_json)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(input.requestId ?? null, input.tournamentId, input.matchId ?? null, input.actor ?? null,
      input.time, input.action, input.reason, JSON.stringify(input.before), JSON.stringify(input.after))
  }

  auditPage(id: string, before: number | null): AuditRecord[] {
    this.event(id)
    const rows = this.db.prepare(`SELECT a.id,a.match_id,a.actor_id,u.name,a.time,a.action,a.reason,a.before_json,a.after_json
      FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.tournament_id=? AND (? IS NULL OR a.id<?)
      ORDER BY a.id DESC LIMIT 50`).all(id, before, before)
    return rows.map((row) => ({
      id: Number(row.id), matchId: row.match_id as string | null,
      actor: row.actor_id ? { id: String(row.actor_id), name: String(row.name) } : null, at: Number(row.time),
      action: String(row.action), reason: String(row.reason), before: JSON.parse(String(row.before_json)), after: JSON.parse(String(row.after_json)),
    }))
  }

  private refreshCompletion(id: string) {
    const open = this.db.prepare(`SELECT 1 FROM matches WHERE tournament_id=? AND stage IN ('final','bronze') AND status<>'complete'`).get(id)
    this.db.prepare('UPDATE tournaments SET status=? WHERE id=?').run(open ? 'running' : 'complete', id)
  }

  private feeds(match: MatchRow) {
    if (match.stage === 'final' || match.stage === 'bronze') return []
    const side: Side = match.number % 2 === 0 ? 'blue' : 'orange'
    const candidates = this.db.prepare('SELECT * FROM matches WHERE tournament_id=? AND round=? AND number IN (?,?)')
      .all(match.tournament_id, match.round + 1, Math.floor(match.number / 2), match.stage === 'semi' ? 1 : -1) as MatchRow[]
    return candidates.map((target) => ({ side, target }))
  }

  private unplace(match: MatchRow) {
    const feeds = this.feeds(match)
    if (feeds.some(({ target }) => target.status !== 'ready' && target.status !== 'pending')) {
      throw new TournamentError(409, 'Trận nhận suất đã bắt đầu. Hãy giữ nguyên sơ đồ hiện tại.')
    }
    for (const { side, target } of feeds) {
      const column = side === 'blue' ? 'blue_id' : 'orange_id'
      this.db.prepare(`UPDATE matches SET ${column}=NULL,status='pending' WHERE id=?`).run(target.id)
    }
    return feeds.map(({ target }) => target.id)
  }

  admin(id: string, actor: SettingsActor, event: AdminRequest, time: number, runtime: {
    before: unknown; after: unknown; replay?: ReplayArchive; validate: () => void
  }) {
    return transaction(this.db, () => {
      const match = this.match(id)
      const logged = this.db.prepare('SELECT actor_id,match_id,action,reason FROM audit_log WHERE request_id=?').get(event.requestId)
      if (logged) {
        if (logged.actor_id !== actor.id || logged.match_id !== id || logged.action !== event.kind || logged.reason !== event.reason) {
          throw new TournamentError(409, 'Mã thao tác đã được dùng cho yêu cầu khác.')
        }
        return { duplicate: true, series: series(match), invalidate: [] as string[] }
      }
      const games = this.db.prepare('SELECT * FROM game_rounds WHERE match_id=? ORDER BY number').all(id)
      const before = { match, downstream: this.feeds(match).map(({ target }) => target), runtime: runtime.before }
      let voided: unknown = null
      let invalidate: string[] = []
      runtime.validate()
      const disconnected = match.status === 'review' && match.review_reason === 'disconnect'
      if (event.kind === 'restart' && disconnected) {
        this.db.prepare("UPDATE matches SET status='active',review_reason=NULL,next_game_at=NULL WHERE id=?").run(id)
      } else if (event.kind === 'extend') {
        if (match.status !== 'review' || disconnected) throw new TournamentError(409, 'Chỉ mở ván phụ cho trận đang chờ xử lý hòa.')
        const maxDraws = this.event(match.tournament_id).max_draws
        this.db.prepare("UPDATE matches SET status='active',extra_draws=?,next_game_at=?,review_reason=NULL WHERE id=?")
          .run(match.draws - maxDraws + 1, time + breakMs, id)
      } else if (event.kind === 'award') {
        if (!match.blue_id || !match.orange_id || (!playable(match.status) && match.status !== 'review')) {
          throw new TournamentError(409, 'Trận cần đủ hai người và chưa có kết quả chính thức.')
        }
        if (event.ground === 'draw' && (match.status !== 'review' || disconnected)) throw new TournamentError(409, 'Trận chưa chạm giới hạn hòa.')
        const winner = event.winner === 'blue' ? match.blue_id : match.orange_id
        this.db.prepare("UPDATE matches SET status='complete',winner_id=?,decision=?,next_game_at=NULL,review_reason=NULL WHERE id=?")
          .run(winner, event.ground, id)
        this.advanceWinner(match, winner)
        this.refreshCompletion(match.tournament_id)
      } else if (event.kind === 'void') {
        if (match.games !== event.gameNumber || match.status === 'bye' || (!match.decision && !games.length)) {
          throw new TournamentError(409, 'Ván được chọn không còn là kết quả mới nhất.')
        }
        if (match.winner_id) invalidate = this.unplace(match)
        const kept = match.decision ? games : games.slice(0, -1)
        if (!match.decision) {
          voided = games.at(-1)!
          this.db.prepare('DELETE FROM game_rounds WHERE match_id=? AND number=?').run(id, match.games)
          this.db.prepare("UPDATE replays SET status='voided' WHERE match_id=? AND round_number=? AND status='finished'").run(id, match.games)
        }
        const blue = kept.filter((round) => round.winner === 'blue').length
        const orange = kept.filter((round) => round.winner === 'orange').length
        const draws = kept.length - blue - orange
        const status = !kept.length ? 'ready' : draws >= this.event(match.tournament_id).max_draws + match.extra_draws ? 'review' : 'active'
        this.db.prepare(`UPDATE matches SET status=?,winner_id=NULL,decision=NULL,blue_wins=?,orange_wins=?,draws=?,games=?,next_game_at=?,
          review_reason=? WHERE id=?`).run(status, blue, orange, draws, kept.length, status === 'active' ? time + breakMs : null,
          status === 'review' ? 'draws' : null, id)
        this.refreshCompletion(match.tournament_id)
      }
      if (runtime.replay) this.saveReplay(runtime.replay)
      const after = this.match(id)
      this.audit({ tournamentId: match.tournament_id, matchId: id, actor: actor.id, requestId: event.requestId, time,
        action: event.kind, reason: event.reason, before: { ...before, game: voided }, after: {
          match: after, downstream: this.feeds(after).map(({ target }) => target), runtime: runtime.after, replayId: runtime.replay?.view.id,
        } })
      return { duplicate: false, series: series(after), invalidate }
    })
  }
}
