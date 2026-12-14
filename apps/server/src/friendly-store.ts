import type { DatabaseSync } from 'node:sqlite'
import type { Difficulty, FriendlyRecord, FriendlyStanding, RoundResult, Side, ViewMode } from '@maze-duel/core'

export type FriendlyGame = {
  code: string
  number: number
  difficulty: Difficulty
  mode: ViewMode
  result: RoundResult
  seats: Record<Side, { name: string; accountId: string | null }>
}

type Row = {
  finished_at: number; difficulty: Difficulty; mode: ViewMode; blue_user: string | null; orange_user: string | null
  blue_name: string; orange_name: string; winner: Side | null; reason: RoundResult['reason']
}

/** Results of friendly games. Names are kept as played; accounts are linked when the player was signed in. */
export class FriendlyStore {
  constructor(readonly db: DatabaseSync) {}

  record(game: FriendlyGame, at: number) {
    this.db.prepare(`INSERT INTO friendly_results(finished_at,room_code,round_number,difficulty,mode,blue_user,orange_user,
      blue_name,orange_name,winner,reason) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(at, game.code, game.number, game.difficulty,
      game.mode, game.seats.blue.accountId, game.seats.orange.accountId, game.seats.blue.name, game.seats.orange.name,
      game.result.winner, game.result.reason)
  }

  history(userId: string, limit = 20): FriendlyRecord[] {
    const rows = this.db.prepare(`SELECT * FROM friendly_results WHERE blue_user=? OR orange_user=?
      ORDER BY finished_at DESC, id DESC LIMIT ?`).all(userId, userId, limit) as Row[]
    return rows.map((row) => {
      const side: Side = row.blue_user === userId ? 'blue' : 'orange'
      return {
        at: row.finished_at, difficulty: row.difficulty, mode: row.mode, side, reason: row.reason,
        opponent: side === 'blue' ? row.orange_name : row.blue_name,
        outcome: row.winner === null ? 'draw' : row.winner === side ? 'win' : 'loss',
      }
    })
  }

  /** Ranks by wins, then fewer losses. Games against oneself or a guest do not count. */
  leaderboard(limit = 20): FriendlyStanding[] {
    return this.db.prepare(`WITH counted AS (
        SELECT * FROM friendly_results WHERE blue_user IS NOT NULL AND orange_user IS NOT NULL AND blue_user<>orange_user
      ), games AS (
        SELECT blue_user AS user, winner='blue' AS w, winner IS NULL AS d, winner='orange' AS l FROM counted
        UNION ALL SELECT orange_user, winner='orange', winner IS NULL, winner='blue' FROM counted
      )
      SELECT u.id, u.name, SUM(coalesce(w,0)) AS wins, SUM(d) AS draws, SUM(coalesce(l,0)) AS losses
      FROM games g JOIN users u ON u.id=g.user GROUP BY u.id
      ORDER BY wins DESC, losses ASC, draws DESC, u.name LIMIT ?`).all(limit).map((row) => ({
      id: String(row.id), name: String(row.name), wins: Number(row.wins), draws: Number(row.draws), losses: Number(row.losses),
    }))
  }
}
