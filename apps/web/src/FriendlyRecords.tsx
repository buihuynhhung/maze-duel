import { History, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FriendlyRecord, FriendlyStanding } from '@maze-duel/core'
import { api } from './tournament-api'
import { vi } from './vi'

const outcomes = { win: 'Thắng', loss: 'Thua', draw: 'Hòa' } as const
const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

export function FriendlyLeaderboard() {
  const [rows, setRows] = useState<FriendlyStanding[] | null>(null)
  useEffect(() => {
    let active = true
    void api<FriendlyStanding[]>('/friendly/leaderboard').then((next) => { if (active) setRows(next) }).catch(() => { if (active) setRows([]) })
    return () => { active = false }
  }, [])
  return (
    <section className="surface friendly-records" aria-label="Bảng xếp hạng giao hữu">
      <h2><Trophy size={18} /> Bảng xếp hạng giao hữu</h2>
      <p className="room-caption">Chỉ tính ván giữa hai người cùng đăng nhập bằng hai tài khoản khác nhau.</p>
      {rows === null ? <p className="room-caption" role="status">Đang tải…</p> : rows.length === 0 ?
        <p className="room-caption">Chưa có ván nào được tính.</p> : (
          <ol className="standings">
            {rows.map((row) => (
              <li key={row.id}><strong>{row.name}</strong><span>{row.wins} thắng · {row.draws} hòa · {row.losses} thua</span></li>
            ))}
          </ol>
        )}
    </section>
  )
}

export function FriendlyHistory() {
  const [rows, setRows] = useState<FriendlyRecord[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void api<FriendlyRecord[]>('/friendly/history').then((next) => { if (active) setRows(next) })
      .catch((err: Error) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  return (
    <section className="friendly-records account-history" aria-label="Lịch sử giao hữu">
      <h2><History size={17} /> Lịch sử giao hữu</h2>
      {error ? <p className="friendly-error" role="alert">{error}</p> : rows === null ? <p className="room-caption" role="status">Đang tải…</p> :
        rows.length === 0 ? <p className="room-caption">Chưa có ván giao hữu nào khi bạn đăng nhập.</p> : (
          <ul className="standings">
            {rows.map((row, index) => (
              <li key={`${row.at}-${index}`} className={`outcome-${row.outcome}`}>
                <strong>{outcomes[row.outcome]} · {row.opponent}</strong>
                <span>{when.format(row.at)} · {vi.difficulty[row.difficulty].name} · {row.mode === 'fog' ? 'Sương mù' : 'Toàn bản đồ'}</span>
                <small>{vi.reasons[row.reason]}</small>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
