import { chmodSync, closeSync, existsSync, fsyncSync, linkSync, mkdirSync, mkdtempSync, openSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { databaseVersion } from './database'

function verify(db: DatabaseSync) {
  const integrity = db.prepare('PRAGMA integrity_check').all()
  if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok' ||
    db.prepare('PRAGMA foreign_key_check').all().length) {
    throw new Error('SQLite báo lỗi toàn vẹn hoặc khóa ngoại.')
  }
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version)
  const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map((row) => row.name))
  const required = ['users', 'sessions', 'tournaments', 'registrations', 'matches', 'game_rounds']
  if (version >= 2) required.push('audit_log', 'replays')
  if (!Number.isInteger(version) || version < 1 || version > databaseVersion || required.some((table) => !tables.has(table))) {
    throw new Error('Tệp không chứa schema Maze Duel được hỗ trợ.')
  }
}

export function copyDatabase(sourcePath: string, destinationPath: string, restore = false) {
  const source = resolve(sourcePath)
  const destination = resolve(destinationPath)
  const folder = dirname(destination)
  if ([destination, `${destination}-wal`, `${destination}-shm`, `${destination}-journal`].some(existsSync)) {
    throw new Error('Đích hoặc tệp đi kèm đã tồn tại. Hãy chọn tên mới.')
  }
  const sourceDb = new DatabaseSync(source, { readOnly: true })
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    const staging = mkdtempSync(join(folder, '.maze-duel-copy-'))
    try {
      const snapshot = join(staging, 'snapshot.sqlite')
      sourceDb.exec('PRAGMA busy_timeout=5000')
      // A read transaction over the live WAL produces a self-contained SQLite file.
      sourceDb.prepare('VACUUM INTO ?').run(snapshot)
      const copy = new DatabaseSync(snapshot)
      try {
        verify(copy)
        if (restore) {
          // An older snapshot can contain sessions that have since been revoked.
          copy.exec('PRAGMA journal_mode=DELETE; DELETE FROM sessions')
        }
      } finally { copy.close() }
      chmodSync(snapshot, 0o600)
      const snapshotFd = openSync(snapshot, 'r+')
      try { fsyncSync(snapshotFd) } finally { closeSync(snapshotFd) }
      // Publish atomically on the same filesystem and fail if the destination exists.
      linkSync(snapshot, destination)
    } finally { rmSync(staging, { recursive: true, force: true }) }
  } finally { sourceDb.close() }
}
