import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const migrations = ['001_tournaments.sql', '002_administration.sql', '003_review_reason.sql', '004_friendly_results.sql']
export const databaseVersion = migrations.length

export function databasePath() {
  return process.env.MAZE_DB_PATH || fileURLToPath(new URL('../../../data/maze-duel.sqlite', import.meta.url))
}

export function transaction<T>(db: DatabaseSync, operation: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = operation()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function migrate(db: DatabaseSync) {
  transaction(db, () => {
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version)
    if (version < 0 || version > databaseVersion) {
      throw new Error(`Phiên bản dữ liệu Maze Duel không được hỗ trợ (${version}).`)
    }
    for (const [index, filename] of migrations.entries()) {
      if (index < version) continue
      db.exec(readFileSync(new URL(`../migrations/${filename}`, import.meta.url), 'utf8'))
      db.exec(`PRAGMA user_version=${index + 1}`)
    }
  })
}

export function openDatabase(path = databasePath()) {
  const location = path === ':memory:' ? path : resolve(path)
  if (location !== ':memory:') mkdirSync(dirname(location), { recursive: true })
  const db = new DatabaseSync(location)
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON')
    migrate(db)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}
