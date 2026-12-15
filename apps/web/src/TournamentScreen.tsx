import { ArrowLeft, ArrowRight, CalendarDays, GitFork, Medal, Pencil, Settings2, Trash2, Trophy, UsersRound } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { defaultFormats, sizes, stages } from '@maze-duel/core'
import type { Account, BestOf, MatchView, Registration, TournamentSettings, TournamentStatus, TournamentSummary, TournamentView } from '@maze-duel/core'
import { api } from './tournament-api'
import { difficultyOrder, vi } from './vi'
import { matchLabels, reviewLabels, stageLabels } from './tournament-ui'

const tabs = [
  { id: 'so-do', label: 'Sơ đồ đấu', Icon: GitFork },
  { id: 'lich', label: 'Lịch thi đấu', Icon: CalendarDays },
  { id: 'top-3', label: 'Top 3', Icon: Trophy },
  { id: 'duyet', label: 'Duyệt đăng ký', Icon: UsersRound },
] as const
const eventLabels: Record<TournamentStatus, string> = { open: 'Mở đăng ký', running: 'Đang thi đấu', complete: 'Đã kết thúc' }
const formatDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })
const tournamentLink = (id: string, tab = 'so-do') => `#/giai-dau?giai=${id}&tab=${tab}`
const accountLink = (destination: string) => `#/tai-khoan?ve=${encodeURIComponent(destination)}`
const scheduledText = (time: number | null) => time === null ? 'Chưa xếp lịch' : formatDate.format(time)
type Run = (operation: () => Promise<unknown>) => Promise<void>

function TournamentForm({ initial, label, busy, submit }: {
  initial?: TournamentSettings; label: string; busy: boolean; submit: (settings: TournamentSettings) => void
}) {
  return (
    <form onSubmit={(event) => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      submit({
        title: String(values.get('title')), difficulty: values.get('difficulty') as TournamentSettings['difficulty'],
        mode: values.get('mode') as TournamentSettings['mode'], maxDraws: Number(values.get('maxDraws')),
        formats: Object.fromEntries(stages.map((stage) => [stage, Number(values.get(stage)) as BestOf])) as TournamentSettings['formats'],
      })
    }}>
      <label className="friendly-field">Tên giải đấu <input name="title" required minLength={3} maxLength={80} defaultValue={initial?.title} /></label>
      <div className="event-fields">
        <label className="friendly-field">Độ khó<select name="difficulty" defaultValue={initial?.difficulty}>
          {difficultyOrder.map((id) => <option key={id} value={id}>{vi.difficulty[id].name} · {sizes[id]} × {sizes[id]}</option>)}
        </select></label>
        <label className="friendly-field">Tầm nhìn<select name="mode" defaultValue={initial?.mode}><option value="full">Toàn bản đồ</option><option value="fog">Sương mù</option></select></label>
        <label className="friendly-field">Giới hạn ván hòa<input name="maxDraws" type="number" min={1} max={12} defaultValue={initial?.maxDraws ?? 3} required /></label>
      </div>
      <div className="event-fields">
        {stages.map((stage) => <label className="friendly-field" key={stage}>{stageLabels[stage]}<select aria-label={stageLabels[stage]} name={stage}
          defaultValue={initial?.formats[stage] ?? defaultFormats[stage]}>
          {[1, 3, 5].map((format) => <option key={format} value={format}>BO{format}</option>)}
        </select></label>)}
      </div>
      <button className="btn btn-primary" disabled={busy} type="submit">{label} <ArrowRight size={16} /></button>
    </form>
  )
}

function CreateTournament({ run, busy }: { run: Run; busy: boolean }) {
  return (
    <details className="surface tournament-form">
      <summary><Settings2 size={18} /> Tạo giải đấu</summary>
      <TournamentForm label="Mở đăng ký" busy={busy} submit={(settings) => void run(async () => {
        const { id } = await api<{ id: string }>('/organizer/tournaments', 'POST', settings)
        window.location.hash = tournamentLink(id, 'duyet')
      })} />
    </details>
  )
}

/** Organizers can still change or drop a tournament until the draw locks it. */
function EditTournament({ event, run, busy }: { event: TournamentView; run: Run; busy: boolean }) {
  const { title, difficulty, mode, maxDraws, formats } = event
  return (
    <details className="surface tournament-form">
      <summary><Pencil size={18} /> Sửa thông tin giải</summary>
      <TournamentForm key={JSON.stringify({ title, difficulty, mode, maxDraws, formats })} initial={{ title, difficulty, mode, maxDraws, formats }}
        label="Lưu thay đổi" busy={busy} submit={(settings) => void run(() => api(`/organizer/tournaments/${event.id}`, 'PUT', settings))} />
      <div className="tournament-danger">
        <p className="room-caption">Xóa giải sẽ xóa cả danh sách đăng ký và nhật ký của giải. Chỉ làm được trước khi bốc thăm.</p>
        <button className="btn btn-outline" type="button" disabled={busy} onClick={() => {
          if (!window.confirm(`Xóa giải “${event.title}”? Thao tác này không hoàn tác được.`)) return
          void run(async () => {
            await api(`/organizer/tournaments/${event.id}`, 'DELETE')
            window.location.hash = '#/giai-dau'
          })
        }}><Trash2 size={16} /> Xóa giải</button>
      </div>
    </details>
  )
}

function MatchCard({ match, tournamentId }: { match: MatchView; tournamentId: string }) {
  return (
    <article className="surface match-card" aria-label={`${stageLabels[match.stage]} · Trận ${match.stage === 'bronze' ? 1 : match.number + 1}`}>
      <div className="match-card-heading"><span>BO{match.bestOf}</span><span>{matchLabels[match.status]}{match.review ? ` · ${reviewLabels[match.review]}` : ''}</span></div>
      {(['blue', 'orange'] as const).map((side) => (
        <div key={side} className={`match-seat${match.winner === side ? ' winner' : ''}`}>
          <span className={`legend-dot ${side}`} /><span>{match[side]?.name ?? (match.status === 'bye' ? 'Miễn đấu' : 'Đang chờ')}</span>
          <strong>{match.status === 'bye' ? '–' : match.score[side]}</strong>
        </div>
      ))}
      {match.scheduledAt !== null && <p>{scheduledText(match.scheduledAt)}</p>}
      {match.canEnter && <a className="btn btn-primary" href={`#/thi-dau?tran=${match.matchId}&giai=${tournamentId}`}>Vào trận <ArrowRight size={14} /></a>}
      {match.canWatch && <a className="btn btn-outline" href={`#/khan-gia?tran=${match.matchId}&giai=${tournamentId}`}>Xem trận có độ trễ</a>}
    </article>
  )
}

function Bracket({ event }: { event: TournamentView }) {
  const groups = stages.map((stage) => ({ stage, matches: event.matches.filter((match) => match.stage === stage) })).filter((group) => group.matches.length > 0)
  return groups.length ? (
    <div className="tournament-bracket" aria-label="Sơ đồ loại trực tiếp" tabIndex={0}>
      {groups.map(({ stage, matches }) => <section key={stage} className="bracket-round">
        <h2>{stageLabels[stage]}</h2>
        {matches.map((match) => <MatchCard key={match.matchId} match={match} tournamentId={event.id} />)}
      </section>)}
    </div>
  ) : <div className="surface tournament-empty">Sơ đồ xuất hiện sau khi ban tổ chức duyệt và bốc thăm.</div>
}

function localInput(time: number | null) {
  if (time === null) return ''
  return new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function Schedule({ event, organizer, run, busy }: { event: TournamentView; organizer: boolean; run: Run; busy: boolean }) {
  const schedule = [...event.matches].filter((match) => match.status !== 'bye')
    .sort((a, b) => (a.scheduledAt ?? Infinity) - (b.scheduledAt ?? Infinity) || a.round - b.round || a.number - b.number)
  if (!schedule.length) return <div className="surface tournament-empty">Lịch thi đấu xuất hiện sau khi có sơ đồ.</div>
  return (
    <div className="schedule-list">
      {schedule.map((match) => (
        <div className="surface schedule-item" key={match.matchId}>
          <MatchCard match={match} tournamentId={event.id} />
          <div className="schedule-details">
            <strong>{stageLabels[match.stage]} · Trận {match.stage === 'bronze' ? 1 : match.number + 1}</strong>
            <span>{scheduledText(match.scheduledAt)}</span>
            {organizer && (match.status === 'pending' || match.status === 'ready') && (
              <form key={match.scheduledAt} onSubmit={(event) => {
                event.preventDefault()
                const time = String(new FormData(event.currentTarget).get('time') ?? '')
                void run(() => api(`/organizer/matches/${match.matchId}/schedule`, 'PATCH', { scheduledAt: time ? new Date(time).toISOString() : null }))
              }}>
                <label className="friendly-field">Giờ thi đấu<input type="datetime-local" name="time" defaultValue={localInput(match.scheduledAt)} /></label>
                <button type="submit" className="btn btn-outline" disabled={busy}>Lưu lịch</button>
              </form>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function Roster({ event, busy, run }: { event: TournamentView; busy: boolean; run: Run }) {
  const labels: Record<Registration['status'], string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' }
  return (
    <section className="surface tournament-roster">
      <div className="section-heading">
        <div><h2>Danh sách đăng ký</h2><p>{event.approved} người đã duyệt · {event.registered} đăng ký</p></div>
        {event.status === 'open' && <button className="btn btn-primary" disabled={busy || event.approved < 2}
          onClick={() => void run(() => api(`/organizer/tournaments/${event.id}/draw`, 'POST'))} type="button">Bốc thăm</button>}
      </div>
      {event.status === 'open' && <p className="room-caption">Bốc thăm sẽ khóa danh sách. Hạt giống có số nhỏ hơn được ưu tiên khi có suất miễn đấu.</p>}
      {!event.roster.length && <p className="room-caption">Chưa có người đăng ký.</p>}
      {event.roster.map((player) => (
        <form key={`${player.id}-${player.seed}-${player.status}`} className="roster-row" onSubmit={(submission) => {
          submission.preventDefault()
          const form = new FormData(submission.currentTarget)
          const pressed = (submission.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
          const seed = String(form.get('seed') ?? '')
          void run(() => api(`/organizer/tournaments/${event.id}/registrations/${player.id}`, 'PATCH', {
            status: pressed?.value === 'rejected' ? 'rejected' : 'approved', seed: seed ? Number(seed) : null,
          }))
        }}>
          <div><strong>{player.name}</strong><p>{player.email} · {labels[player.status]}</p></div>
          {event.status === 'open' && <>
            <label className="friendly-field">Hạt giống<input type="number" name="seed" defaultValue={player.seed ?? ''} min={1} max={50} /></label>
            <button type="submit" className="btn btn-outline" disabled={busy} value="approved">{player.status === 'approved' ? 'Lưu duyệt' : 'Duyệt'}</button>
            <button type="submit" className="btn btn-outline" disabled={busy} value="rejected">Từ chối</button>
          </>}
        </form>
      ))}
    </section>
  )
}

export function TournamentScreen({ id, tab }: { id: string; tab: string }) {
  const [account, setAccount] = useState<Account | null>(null)
  const [events, setEvents] = useState<TournamentSummary[]>([])
  const [view, setView] = useState<TournamentView | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const activeId = useRef(id)
  activeId.current = id
  const organizer = account?.role === 'organizer'
  const event = view?.id === id ? view : null
  const currentTab = tabs.find((entry) => entry.id === tab && (entry.id !== 'duyet' || organizer))?.id ?? 'so-do'

  const load = useCallback(async () => {
    if (id) {
      const result = await api<TournamentView>(`/tournaments/${id}`)
      if (activeId.current === id) setView(result)
    } else {
      const result = await api<TournamentSummary[]>('/tournaments')
      if (!activeId.current) setEvents(result)
    }
  }, [id])
  useEffect(() => {
    let current = true
    setLoaded(false)
    setError('')
    setLoadError('')
    async function refresh() {
      const [user, data] = await Promise.allSettled([api<Account | null>('/auth/me'), load()])
      if (!current) return
      if (user.status === 'fulfilled') setAccount(user.value)
      const failure = data.status === 'rejected' ? data.reason : user.status === 'rejected' ? user.reason : null
      setLoadError(failure instanceof Error ? failure.message : '')
      setLoaded(true)
    }
    void refresh()
    const poll = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 4000)
    return () => { current = false; window.clearInterval(poll) }
  }, [load])

  async function run(operation: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try { await operation(); await load() } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="shell tournament-shell">
      <div className="practice-heading">
        <div>
          <a className="back-link" href={id ? '#/giai-dau' : '#/'}><ArrowLeft size={15} /> {id ? 'Tất cả giải đấu' : 'Trang chủ'}</a>
          <h1>{event?.title ?? 'Giải đấu'}</h1>
        </div>
        <a className="btn btn-outline" href={accountLink(id ? tournamentLink(id, currentTab) : '#/giai-dau')}>{account ? account.name : 'Đăng nhập'}</a>
      </div>
      {(error || loadError) && <p className="friendly-error" role="alert">{error || loadError}</p>}
      {!loaded && <p className="room-caption" role="status">Đang tải giải đấu…</p>}
      {!id && (
        <>
          {organizer ? <CreateTournament run={run} busy={busy} /> : loaded && (
            <p className="room-caption organizer-hint">
              {account
                ? <>Tài khoản <strong>{account.email}</strong> là người chơi nên chỉ đăng ký được giải. Để tạo giải, người quản trị máy chủ cấp quyền ban tổ chức bằng lệnh <code>npm run admin:role -- {account.email}</code>, rồi tải lại trang.</>
                : <>Ban tổ chức <a href={accountLink('#/giai-dau')}>đăng nhập</a> để tạo giải đấu. Người chơi đăng nhập để đăng ký.</>}
            </p>
          )}
          <div className="event-list">
            {events.map((item) => (
              <a key={item.id} className="surface event-card" href={tournamentLink(item.id)}>
                <Trophy size={21} />
                <div><h2>{item.title}</h2><p>{eventLabels[item.status]} · {item.approved} người được duyệt</p></div>
                <ArrowRight size={18} />
              </a>
            ))}
          </div>
          {loaded && !events.length && !error && !loadError && <p className="surface tournament-empty">Chưa có giải đấu mở trên máy chủ này.</p>}
        </>
      )}
      {event && (
        <>
          <div className="event-overview">
            <span className="hero-tag">{eventLabels[event.status]}</span>
            <span>{event.approved} người được duyệt · {vi.difficulty[event.difficulty].name} · {event.mode === 'fog' ? 'Sương mù' : 'Toàn bản đồ'}</span>
            {event.registration && <span className="signup-status" role="status">{event.registration === 'pending' ? 'Đang chờ duyệt' :
              event.registration === 'approved' ? 'Đã duyệt đăng ký' : 'Đăng ký bị từ chối'}</span>}
            {event.status === 'open' && event.registration && event.registration !== 'rejected' && (
              <button className="btn btn-outline" disabled={busy} type="button" onClick={() => {
                if (window.confirm('Rút đăng ký khỏi giải này? Bạn có thể đăng ký lại khi giải chưa bốc thăm.')) {
                  void run(() => api(`/tournaments/${id}/register`, 'DELETE'))
                }
              }}>Rút đăng ký</button>
            )}
            {event.status === 'open' && !event.registration && (
              account ? <button className="btn btn-primary" disabled={busy} type="button"
                onClick={() => void run(() => api(`/tournaments/${id}/register`, 'POST'))}>Đăng ký giải đấu</button> :
                <a className="btn btn-outline" href={accountLink(tournamentLink(id))}>Đăng nhập để đăng ký</a>
            )}
          </div>
          <nav className="tournament-tabs" aria-label="Nội dung giải đấu">
            {tabs.filter((entry) => entry.id !== 'duyet' || organizer).map(({ id: value, label, Icon }) => (
              <a key={value} href={tournamentLink(id, value)} aria-current={currentTab === value ? 'page' : undefined}><Icon size={17} /> {label}</a>
            ))}
            {organizer && <a href={`#/dieu-hanh?giai=${id}`}><Settings2 size={17} /> Điều hành</a>}
          </nav>
          {currentTab === 'so-do' && <Bracket event={event} />}
          {currentTab === 'lich' && <Schedule event={event} organizer={organizer} busy={busy} run={run} />}
          {currentTab === 'duyet' && organizer && <>
            {event.status === 'open' && <EditTournament event={event} busy={busy} run={run} />}
            <Roster event={event} busy={busy} run={run} />
          </>}
          {currentTab === 'top-3' && (
            event.awards.length ? <div className="award-grid">
              {event.awards.map(({ rank, player }) => <article key={rank} className={`surface award-card award-${rank}`}>
                <Medal size={34} /><span>Hạng {rank}</span><h2>{player.name}</h2>
              </article>)}
            </div> : <div className="surface tournament-empty">Top 3 được công bố khi các trận tranh giải đã hoàn tất.</div>
          )}
        </>
      )}
    </main>
  )
}
