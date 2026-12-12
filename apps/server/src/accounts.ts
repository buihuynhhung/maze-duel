import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Account, Role } from '@maze-duel/core'

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email())
export const nameSchema = z.string().trim().min(1).max(24).regex(/^[^\p{Cc}\p{Cf}]+$/u)
export const passwordSchema = z.string().min(10).max(128)
export const sessionMs = 7 * 24 * 60 * 60 * 1000
export const sessionCookie = 'maze_session'
const dummy = `${Buffer.alloc(16).toString('hex')}.${Buffer.alloc(64).toString('hex')}`
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

function derived(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, 'hex'), 64, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 ** 2 },
      (error, key) => error ? reject(error) : resolve(key))
  })
}

export function cookieToken(cookie: string | undefined) {
  return cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookie}=`))?.slice(sessionCookie.length + 1)
}

export class AccountStore {
  constructor(readonly db: DatabaseSync) {}

  async create(name: string, email: string, password: string, role: Role = 'player'): Promise<Account | null> {
    const salt = randomBytes(16).toString('hex')
    const key = await derived(password, salt)
    const id = randomUUID()
    const row = this.db.prepare(`INSERT INTO users(id,email,name,password_hash,role)
      VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING`).run(id, email, name, `${salt}.${key.toString('hex')}`, role)
    return row.changes ? { id, email, name, role } : null
  }

  async authenticate(email: string, password: string): Promise<Account | null> {
    const row = this.db.prepare('SELECT id,email,name,role,password_hash FROM users WHERE email=?').get(email) as
      (Account & { password_hash: string }) | undefined
    const [salt, stored] = (row?.password_hash ?? dummy).split('.')
    const key = await derived(password, salt)
    if (!timingSafeEqual(key, Buffer.from(stored, 'hex')) || !row) return null
    return { id: row.id, email: row.email, name: row.name, role: row.role }
  }

  startSession(userId: string, now = Date.now()) {
    const token = randomBytes(32).toString('base64url')
    this.db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now)
    this.db.prepare('INSERT INTO sessions(digest,user_id,expires_at) VALUES (?,?,?)').run(digest(token), userId, now + sessionMs)
    return token
  }

  account(token: string | undefined, now = Date.now()) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
    return this.db.prepare(`SELECT u.id,u.email,u.name,u.role FROM users u
      JOIN sessions s ON s.user_id=u.id WHERE s.digest=? AND s.expires_at>?`).get(digest(token), now) as Account | undefined ?? null
  }

  endSession(token: string | undefined) {
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) this.db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token))
  }
}
