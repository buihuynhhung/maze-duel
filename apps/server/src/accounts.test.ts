import { expect, it } from 'vitest'
import { AccountStore, cookieToken, sessionMs } from './accounts'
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
