import { ArrowLeft, Download, Eye, ListChecks, Settings2, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { itemKinds, maximumSpectatorDelay, minimumSpectatorDelay, stages } from '@maze-duel/core'
import type { AdminAction, AuditRecord, EventOperations, OperationMatch, OperationsView, Side, Stage, TacticalConfig, ViewMode } from '@maze-duel/core'
import { api } from './tournament-api'
import { matchLabels, phaseLabels, reviewLabels, stageLabels } from './tournament-ui'

const labels: Record<AdminAction['kind'], string> = {
  pause: 'Tạm dừng', resume: 'Tiếp tục', restart: 'Đấu lại ván', extend: 'Mở thêm ván phụ',
  award: 'Chốt người thắng', void: 'Hủy kết quả mới nhất',
}
const recordLabels: Record<string, string> = {
  'round-result': 'Kết quả ván', draw: 'Bốc thăm', settings: 'Cấu hình', registration: 'Duyệt đăng ký',
  schedule: 'Xếp lịch', 'reconnect-timeout': 'Hết hạn kết nối lại', edit: 'Sửa thông tin giải', withdrawal: 'Rút đăng ký',
}
const itemNames = { radar: 'Radar', speed: 'Tăng tốc', trap: 'Bẫy', shield: 'Khiên' } as const
const parameters = [
  ['visionRadius', 'Bán kính tầm nhìn (ô)', 1, 8, 1],
  ['speedBonus', 'Hệ số cộng tốc độ', 0, 1, 0.01],
  ['slowReduction', 'Hệ số giảm tốc độ', 0, 0.8, 0.01],
  ['speedMs', 'Tăng tốc (ms)', 50, 60000, 50],
  ['slowMs', 'Làm chậm (ms)', 50, 60000, 50],
  ['trapMs', 'Tuổi bẫy (ms)', 50, 60000, 50],
  ['radarMs', 'Radar (ms)', 50, 60000, 50],
  ['shieldMs', 'Khiên (ms)', 50, 60000, 50],
  ['doorMs', 'Cửa đóng (ms)', 50, 60000, 50],
  ['doorCooldownMs', 'Hồi công tắc (ms)', 0, 60000, 50],
  ['itemCooldownMs', 'Hồi vật phẩm (ms)', 0, 60000, 50],
] as const
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'medium' })

function actions(match: OperationMatch): AdminAction['kind'][] {
  const phase = match.live?.phase
  const running = phase === 'PLAYING' || phase === 'COUNTDOWN' || phase === 'PAUSED' || phase === 'RECONNECTING'
  const disconnected = match.status === 'review' && match.review === 'disconnect'
  return [
    ...(running ? [phase === 'PAUSED' ? 'resume' : 'pause', 'restart'] as const : []),
    ...(phase === 'CANCELLED' || disconnected ? ['restart'] as const : []),
    ...(match.status === 'review' && !disconnected ? ['extend'] as const : []),
    ...(match.blue && match.orange && ['ready', 'active', 'review'].includes(match.status) ? ['award'] as const : []),
    ...(!running && match.status !== 'bye' && (match.games > 0 || match.status === 'complete') ? ['void'] as const : []),
  ]
}

function MatchControl({ match, id, run, busy }: {
  match: OperationMatch; id: string; run: (path: string, method: string, body: unknown) => Promise<boolean>; busy: boolean
}) {
  const list = actions(match)
  const [selected, setSelected] = useState<AdminAction['kind']>(list[0] ?? 'pause')
  const kind = list.includes(selected) ? selected : list[0]
  const [reason, setReason] = useState('')
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  function changeReason(value: string) { setReason(value); setRequestId(crypto.randomUUID()) }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!kind) return
    const values = new FormData(event.currentTarget)
    const action = kind === 'award' ? { kind, winner: values.get('winner'), ground: values.get('ground') } :
      kind === 'void' ? { kind, gameNumber: match.games } : { kind }
    if (await run(`/organizer/matches/${match.matchId}/control`, 'POST', { ...action, reason, requestId })) changeReason('')
  }

  return (
    <section className="surface operation-panel">
      <h2>{stageLabels[match.stage]} · BO{match.bestOf}</h2>
      <div className="operation-match-status">
        <span>{matchLabels[match.status]}{match.review ? ' · ' + reviewLabels[match.review] : ''}{match.live ? ' · ' + phaseLabels[match.live.phase] : ''}</span>
        <strong>{match.blue?.name ?? 'Đang chờ'} {match.score.blue} – {match.score.orange} {match.orange?.name ?? 'Đang chờ'}</strong>
        <span>{match.games} ván · {match.draws} hòa</span>
        {match.live && <span>Xanh {match.live.connected.blue ? 'đã kết nối' : 'ngoại tuyến'} · Cam {match.live.connected.orange ? 'đã kết nối' : 'ngoại tuyến'}</span>}
      </div>
      <div className="tournament-actions">
        <a className="btn btn-outline" href={`#/khan-gia?tran=${match.matchId}&giai=${id}`}><Eye size={16} /> Xem có độ trễ</a>
        <a className="btn btn-outline" href={`#/phat-lai?tran=${match.matchId}&giai=${id}`}>Phát lại ({match.replays})</a>
      </div>
      {kind && <form className="operation-editor" onSubmit={(event) => void submit(event)}>
        <label className="friendly-field">Thao tác<select value={kind} onChange={(event) => {
          setSelected(event.currentTarget.value as AdminAction['kind'])
          setRequestId(crypto.randomUUID())
        }}>{list.map((value) => <option value={value} key={value}>{labels[value]}</option>)}</select></label>
        {kind === 'award' && <div className="event-fields" onChange={() => setRequestId(crypto.randomUUID())}>
          <label className="friendly-field">Người thắng<select name="winner" aria-label="Người thắng">
            {(['blue', 'orange'] as Side[]).map((side) => <option key={side} value={side}>{match[side]?.name}</option>)}
          </select></label>
          <label className="friendly-field">Căn cứ<select name="ground" defaultValue={match.review === 'draws' ? 'draw' : 'absence'}>
            <option value="absence">Đối thủ vắng mặt</option><option value="technical">Sự cố kỹ thuật</option>
            {match.review === 'draws' && <option value="draw">Đạt giới hạn hòa</option>}
          </select></label>
        </div>}
        {kind === 'void' && <p className="room-caption">Thao tác có thể rút suất đi tiếp. Trận nhận suất đã bắt đầu sẽ chặn thay đổi.</p>}
        <label className="friendly-field">Lý do<textarea required minLength={5} maxLength={500} value={reason} onChange={(event) => changeReason(event.currentTarget.value)} /></label>
        <button className="btn btn-primary" disabled={busy} type="submit">Áp dụng {labels[kind].toLowerCase()}</button>
      </form>}
    </section>
  )
}

function Settings({ view, id, busy, run }: { view: OperationsView; id: string; busy: boolean; run: Parameters<typeof MatchControl>[0]['run'] }) {
  const locked = view.status !== 'open'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const tactics: TacticalConfig = locked ? view.tactics : {
      ...view.tactics,
      ...Object.fromEntries(parameters.map(([key]) => [key, Number(form.get(key))])),
      switches: form.has('switches'),
      enabled: Object.fromEntries(itemKinds.map((item) => [item, form.has(item)])) as TacticalConfig['enabled'],
    }
    const stageModes = locked ? view.stageModes : Object.fromEntries(stages.flatMap((stage) => {
      const mode = form.get(stage)
      return mode === 'full' || mode === 'fog' ? [[stage, mode] as [Stage, ViewMode]] : []
    }))
    const operations: EventOperations = {
      spectatorEnabled: form.has('spectatorEnabled'), spectatorDelay: Number(form.get('spectatorDelay')),
      roundSeconds: locked ? view.roundSeconds : Number(form.get('roundSeconds')), tactics, stageModes,
    }
    await run(`/organizer/tournaments/${id}/settings`, 'PATCH', {
      title: form.get('title'), difficulty: locked ? view.difficulty : form.get('difficulty'), mode: locked ? view.mode : form.get('mode'),
      reason: form.get('reason'), operations,
    })
  }
  return (
    <section className="surface operation-panel">
      <h2>Cấu hình giải</h2>
      <form className="operation-editor" onSubmit={(event) => void submit(event)}>
        <label className="friendly-field">Tên giải<input name="title" defaultValue={view.title} minLength={3} maxLength={80} required /></label>
        <div className="event-fields">
          <label className="flag-label"><input name="spectatorEnabled" type="checkbox" defaultChecked={view.spectatorEnabled} /> Bật khán giả</label>
          <label className="friendly-field">Độ trễ khán giả (giây)<input name="spectatorDelay" type="number" min={minimumSpectatorDelay}
            max={maximumSpectatorDelay} defaultValue={view.spectatorDelay} required /></label>
        </div>
        {locked && <p className="room-caption">Luật thi đấu đã khóa sau khi bốc thăm.</p>}
        <fieldset disabled={locked} className="operation-rules">
          <legend>Luật thi đấu</legend>
          <div className="event-fields">
            <label className="friendly-field">Thời gian mỗi ván (giây)<input name="roundSeconds" type="number" min={10} max={180} defaultValue={view.roundSeconds} /></label>
            <label className="friendly-field">Độ khó<select name="difficulty" defaultValue={view.difficulty}>
              <option value="easy">Dễ · 15 × 15</option><option value="normal">Trung bình · 21 × 21</option><option value="hard">Khó · 25 × 25</option>
            </select></label>
            <label className="friendly-field">Tầm nhìn mặc định<select name="mode" defaultValue={view.mode}><option value="full">Toàn bản đồ</option><option value="fog">Sương mù</option></select></label>
          </div>
          <details><summary>Tầm nhìn theo vòng</summary><div className="event-fields">
            {stages.map((stage) => <label className="friendly-field" key={stage}>{stageLabels[stage]}<select name={stage} defaultValue={view.stageModes[stage] ?? ''}>
              <option value="">Theo mặc định</option><option value="full">Toàn bản đồ</option><option value="fog">Sương mù</option>
            </select></label>)}
          </div></details>
          <details><summary>Vật phẩm và cửa</summary>
            <div className="tournament-actions">
              {itemKinds.map((kind) => <label className="flag-label" key={kind}><input name={kind} type="checkbox" defaultChecked={view.tactics.enabled[kind]} /> {itemNames[kind]}</label>)}
              <label className="flag-label"><input name="switches" type="checkbox" defaultChecked={view.tactics.switches} /> Công tắc</label>
            </div>
            <div className="event-fields">{parameters.map(([key, description, min, max, step]) => (
              <label className="friendly-field" key={key}>{description}<input type="number" name={key} defaultValue={view.tactics[key]} {...{ min, max, step }} required /></label>
            ))}</div>
          </details>
        </fieldset>
        <label className="friendly-field">Lý do thay đổi<textarea name="reason" minLength={5} maxLength={500} required /></label>
        <button className="btn btn-primary" disabled={busy} type="submit">Lưu cấu hình</button>
      </form>
    </section>
  )
}

export function OperationsScreen({ id }: { id: string }) {
  const [overview, setOverview] = useState<OperationsView | null>(null)
  const [tab, setTab] = useState<'matches' | 'settings' | 'audit'>('matches')
  const [matchId, setMatchId] = useState('')
  const [logs, setLogs] = useState<AuditRecord[]>([])
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const route = `/organizer/tournaments/${id}`
  const match = overview?.matches.find((entry) => entry.matchId === matchId) ?? overview?.matches.find((entry) => entry.status !== 'bye')

  useEffect(() => {
    let active = true
    const refresh = () => api<OperationsView>(route + '/operations').then((value) => {
      if (active) setOverview(value)
    }).catch((error: Error) => {
      if (active) setError(error.message)
    })
    void refresh()
    const poll = window.setInterval(() => {
      if (tab === 'matches' && !document.hidden) void refresh()
    }, 2000)
    return () => { active = false; window.clearInterval(poll) }
  }, [route, tab])

  async function audit(before?: number) {
    try {
      const found = await api<AuditRecord[]>(route + '/audit' + (before ? `?before=${before}` : ''))
      setLogs((previous) => before ? [...previous, ...found] : found)
      setMore(found.length === 50)
    } catch (error) { setError((error as Error).message) }
  }
  async function run(path: string, method: string, body: unknown) {
    setBusy(true)
    setError('')
    setSuccess(false)
    try {
      await api(path, method, body)
      setSuccess(true)
      setOverview(await api<OperationsView>(route + '/operations'))
      return true
    } catch (error) { setError((error as Error).message); return false } finally { setBusy(false) }
  }

  return (
    <main className="shell tournament-shell">
      <div className="practice-heading"><div>
        <a className="back-link" href={`#/giai-dau?giai=${id}`}><ArrowLeft size={15} /> Về giải đấu</a>
        <h1>Điều hành giải đấu</h1>
      </div>{overview && <a className="btn btn-outline" href={`/api${route}/results.csv`} download><Download size={16} /> Xuất CSV</a>}</div>
      {error && <p className="friendly-error" role="alert">{error}</p>}
      {success && !error && <p className="operation-success" role="status">Đã lưu thao tác.</p>}
      {!overview && error && <a className="btn btn-outline" href={`#/tai-khoan?ve=${encodeURIComponent(window.location.hash)}`}>Đăng nhập</a>}
      {overview && <>
        <p className="room-caption">{overview.title}</p>
        <nav className="tournament-tabs" aria-label="Điều hành giải">
          <button type="button" aria-pressed={tab === 'matches'} onClick={() => { setTab('matches'); setSuccess(false) }}><ListChecks size={16} /> Trận đấu</button>
          <button type="button" aria-pressed={tab === 'settings'} onClick={() => { setTab('settings'); setSuccess(false) }}><Settings2 size={16} /> Cấu hình</button>
          <button type="button" aria-pressed={tab === 'audit'} onClick={() => { setTab('audit'); setSuccess(false); void audit() }}><ShieldCheck size={16} /> Nhật ký audit</button>
        </nav>
        {tab === 'matches' && (match ? <>
          <label className="friendly-field operation-choice">Chọn trận<select value={match.matchId} onChange={(event) => setMatchId(event.currentTarget.value)}>
            {overview.matches.filter((entry) => entry.status !== 'bye').map((entry) => (
              <option key={entry.matchId} value={entry.matchId}>{stageLabels[entry.stage]} · {entry.stage === 'bronze' ? 1 : entry.number + 1} · {entry.blue?.name ?? '–'} / {entry.orange?.name ?? '–'}</option>
            ))}
          </select></label>
          <MatchControl key={match.matchId} match={match} id={id} busy={busy} run={run} />
        </> : <p className="surface tournament-empty">Các trận xuất hiện sau khi bốc thăm.</p>)}
        {tab === 'settings' && <Settings view={overview} id={id} busy={busy} run={run} />}
        {tab === 'audit' && <section className="surface operation-panel">
          <h2>Nhật ký audit</h2>
          {!logs.length && <p className="room-caption">Chưa có thao tác được ghi.</p>}
          {logs.map((log) => <details key={log.id} className="audit-row">
            <summary><strong>{labels[log.action as AdminAction['kind']] ?? recordLabels[log.action] ?? log.action}</strong>
              <span>{time.format(log.at)} · {log.actor?.name ?? 'Máy chủ'}</span></summary>
            <p>{log.reason}</p>
            <div className="audit-data"><div><strong>Trước</strong><pre>{JSON.stringify(log.before, null, 2)}</pre></div>
              <div><strong>Sau</strong><pre>{JSON.stringify(log.after, null, 2)}</pre></div></div>
          </details>)}
          {more && <button type="button" className="btn btn-outline" onClick={() => void audit(logs.at(-1)?.id)}>Xem thêm</button>}
        </section>}
      </>}
    </main>
  )
}
