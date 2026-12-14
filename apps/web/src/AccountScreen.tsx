import { ArrowRight, KeyRound, LogOut, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Account } from '@maze-duel/core'
import { api } from './tournament-api'
import { FriendlyHistory } from './FriendlyRecords'

export function AccountScreen({ returnTo }: { returnTo: string }) {
  const [account, setAccount] = useState<Account | null>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const destination = /^#\/(giai-dau|thi-dau|dieu-hanh|khan-gia|phat-lai)(\?|$)/.test(returnTo) ? returnTo : '#/giai-dau'

  useEffect(() => {
    let active = true
    void api<Account | null>('/auth/me').then((user) => {
      if (active) setAccount(user)
    }).catch((err: Error) => {
      if (active) setError(err.message)
    }).finally(() => {
      if (active) setBusy(false)
    })
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      setAccount(await api<Account>(`/auth/${mode}`, 'POST', values))
      window.location.hash = destination
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setError('')
    setNotice('')
    if (values.password !== values.confirm) {
      setError('Hai lần nhập mật khẩu mới chưa giống nhau.')
      return
    }
    setBusy(true)
    try {
      await api('/auth/password', 'POST', { current: values.current, password: values.password })
      form.reset()
      setNotice('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.')
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  async function logOut() {
    setBusy(true)
    setError('')
    try {
      await api('/auth/logout', 'POST')
      setAccount(null)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="shell tournament-shell">
      <section className="surface account-panel">
        <span className="friendly-entry-icon"><UserRound size={22} /></span>
        <h1>{account ? 'Tài khoản' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
        {error && <p className="friendly-error" role="alert">{error}</p>}
        {account ? (
          <>
            <p>{account.name} · {account.role === 'organizer' ? 'Ban tổ chức' : 'Người chơi'}</p>
            <p>{account.email}</p>
            <div className="tournament-actions">
              <a className="btn btn-primary" href={destination}>Vào giải đấu <ArrowRight size={16} /></a>
              <button className="btn btn-outline" type="button" onClick={() => void logOut()} disabled={busy}><LogOut size={16} /> Đăng xuất</button>
            </div>
            <form className="account-password" onSubmit={(event) => void changePassword(event)}>
              <h2><KeyRound size={17} /> Đổi mật khẩu</h2>
              {notice && <p className="room-caption" role="status">{notice}</p>}
              <label className="friendly-field">Mật khẩu hiện tại<input name="current" type="password" autoComplete="current-password" required minLength={10} maxLength={128} /></label>
              <label className="friendly-field">Mật khẩu mới<input name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} /></label>
              <label className="friendly-field">Nhập lại mật khẩu mới<input name="confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={128} /></label>
              <button className="btn btn-outline" disabled={busy} type="submit">Đổi mật khẩu</button>
            </form>
            <FriendlyHistory />
          </>
        ) : (
          <form key={mode} onSubmit={(event) => void submit(event)}>
            {mode === 'register' && <label className="friendly-field">Tên hiển thị<input name="name" required maxLength={24} autoComplete="nickname" /></label>}
            <label className="friendly-field">Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
            <label className="friendly-field">Mật khẩu<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required minLength={10} maxLength={128} /></label>
            {mode === 'register' && <p className="room-caption">Dùng từ 10 ký tự trở lên.</p>}
            <div className="tournament-actions">
              <button className="btn btn-primary" disabled={busy} type="submit">{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'} <ArrowRight size={16} /></button>
              <button className="btn btn-outline" disabled={busy} type="button" onClick={() => {
                setError('')
                setMode(mode === 'login' ? 'register' : 'login')
              }}>{mode === 'login' ? 'Tạo tài khoản' : 'Đã có tài khoản'}</button>
            </div>
          </form>
        )}
      </section>
    </main>
  )
}
