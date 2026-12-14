import { expect, it } from 'vitest'
import { accountCacheMs, AccountStore, cookieToken, sessionMs } from './accounts'
import { openDatabase } from './database'

it('băm mật khẩu, phân quyền, hết hạn và thu hồi phiên tài khoản', async () => {
  const db = openDatabase(':memory:')
  try {
    const accounts = new AccountStore(db)
    const password = 'mat-khau-maze-test'
    const user = await accounts.create('Mai', 'mai@example.test', password)
    expect(user?.role).toBe('player')
    expect(db.prepare('SELECT password_hash FROM users').get()?.password_hash).not.toBe(password)
    expect(await accounts.authenticate('mai@example.test', 'some-wrong-password')).toBeNull()
    expect(await accounts.authenticate('mai@example.test', password)).toEqual(user)
    const token = accounts.startSession(user!.id, 1000)
    expect(cookieToken(`theme=dark; maze_session=${token}`)).toBe(token)
    expect(accounts.account(token, 1001)).toEqual(user)
    expect(accounts.account(token, 1000 + sessionMs)).toBeNull()
    accounts.endSession(token)
    expect(accounts.account(token, 1001)).toBeNull()
  } finally { db.close() }
})

it('cache phiên cho socket, hỏi lại SQLite sau hạn cache và bỏ cache ngay khi đăng xuất', async () => {
  const db = openDatabase(':memory:')
  try {
    const accounts = new AccountStore(db)
    const user = await accounts.create('An', 'an@example.test', 'mat-khau-maze-test')
    const token = accounts.startSession(user!.id, 1000)
    const other = accounts.startSession(user!.id, 1000)
    expect(accounts.cachedAccount(token, 2000)).toEqual(user)
    // A session revoked by another process stays cached only until the cache window ends.
    db.prepare('DELETE FROM sessions').run()
    expect(accounts.cachedAccount(token, 2000 + accountCacheMs - 1)).toEqual(user)
    expect(accounts.cachedAccount(token, 2000 + accountCacheMs)).toBeNull()
    const fresh = accounts.startSession(user!.id, 3000)
    expect(accounts.cachedAccount(fresh, 3000)).toEqual(user)
    accounts.endSession(fresh)
    expect(accounts.cachedAccount(fresh, 3001)).toBeNull()
    expect(accounts.cachedAccount(other, 3001)).toBeNull()
    // The cache never extends a session past its own expiry.
    const short = accounts.startSession(user!.id, 5000)
    expect(accounts.cachedAccount(short, 5000 + sessionMs - 1)).toEqual(user)
    expect(accounts.cachedAccount(short, 5000 + sessionMs)).toBeNull()
    expect(accounts.cachedAccount('not-a-token')).toBeNull()
  } finally { db.close() }
})
