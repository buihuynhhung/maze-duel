import { ArrowRight, ArrowUp, BookOpen, Gamepad2, KeyRound, Keyboard, Maximize, Play, ScanLine, Timer, Trophy, UserRound } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { sizes } from '@maze-duel/core'
import type { Difficulty } from '@maze-duel/core'
import { Practice } from './Practice'
import { ItemGuide } from './items'
import { difficultyOrder, vi } from './vi'

const homeLink = '#/'
const practiceLink = '#/luyen-tap'
const friendlyLink = '#/giao-huu'
const tournamentLink = '#/giai-dau'
const guideLink = '#/huong-dan'
const accountLink = '#/tai-khoan'
const difficultyLink = (difficulty: Difficulty) => `${practiceLink}?do-kho=${difficulty}`
const Friendly = lazy(() => import('./Friendly').then((module) => ({ default: module.Friendly })))
const Tournament = lazy(() => import('./TournamentScreen').then((module) => ({ default: module.TournamentScreen })))
const Account = lazy(() => import('./AccountScreen').then((module) => ({ default: module.AccountScreen })))
const Operations = lazy(() => import('./OperationsScreen').then((module) => ({ default: module.OperationsScreen })))
const Watch = lazy(() => import('./MatchPlayback').then((module) => ({ default: module.WatchScreen })))
const Replay = lazy(() => import('./MatchPlayback').then((module) => ({ default: module.ReplayScreen })))

function readPage() {
  const [path, query] = window.location.hash.slice(1).split('?')
  const parameters = new URLSearchParams(query)
  const requested = parameters.get('do-kho')
  const difficulty = difficultyOrder.find((value) => value === requested) ?? 'easy'
  const code = parameters.get('phong')?.toUpperCase().slice(0, 6) ?? ''
  const pages = {
    '/luyen-tap': 'practice', '/giao-huu': 'friendly', '/huong-dan': 'guide',
    '/giai-dau': 'tournament', '/tai-khoan': 'account', '/thi-dau': 'match',
    '/dieu-hanh': 'operations', '/khan-gia': 'watch', '/phat-lai': 'replay',
  } as const
  const page = Object.hasOwn(pages, path) ? pages[path as keyof typeof pages] : 'home'
  return {
    page, difficulty, code, tournament: parameters.get('giai') ?? '', match: parameters.get('tran') ?? '',
    tab: parameters.get('tab') ?? '', destination: parameters.get('ve') ?? '',
  } as const
}

function Mark() {
  return (
    <span className="logo-mark" aria-hidden="true">
      <ScanLine size={24} strokeWidth={1.65} />
      <span />
    </span>
  )
}

function Header({ page }: { page: ReturnType<typeof readPage>['page'] }) {
  return (
    <header className="site-header">
      <div className="shell header-row flex items-center justify-between">
        <a className="wordmark" href={homeLink} aria-label="Maze Duel, trang chủ">
          <Mark /><span>MAZE <b>DUEL</b></span>
        </a>
        <nav className="site-nav" aria-label="Điều hướng chính">
          <a className={page === 'home' ? 'active' : undefined} aria-current={page === 'home' ? 'page' : undefined} href={homeLink}>{vi.nav.home}</a>
          <a className={page === 'practice' ? 'active' : undefined} aria-current={page === 'practice' ? 'page' : undefined} href={practiceLink}>{vi.nav.practice}</a>
          <a className={page === 'friendly' ? 'active' : undefined} aria-current={page === 'friendly' ? 'page' : undefined} href={friendlyLink}>{vi.nav.friendly}</a>
          <a className={page === 'tournament' || page === 'match' ? 'active' : undefined} aria-current={page === 'tournament' ? 'page' : undefined} href={tournamentLink}>Giải đấu</a>
          <a className={page === 'guide' ? 'active' : undefined} aria-current={page === 'guide' ? 'page' : undefined} href={guideLink}>{vi.nav.guide}</a>
        </nav>
        <a className="btn btn-header" href={accountLink} aria-current={page === 'account' ? 'page' : undefined}>
          <UserRound size={16} /> Tài khoản
        </a>
      </div>
    </header>
  )
}

function DifficultyIcon({ difficulty }: { difficulty: Difficulty }) {
  const filled = difficultyOrder.indexOf(difficulty) + 1
  return (
    <div className="difficulty-icon" aria-hidden="true">
      {[1, 2, 3].map((bar) => <i className={bar <= filled ? 'lit' : ''} key={bar} />)}
    </div>
  )
}

function Home() {
  return (
    <main className="shell home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-art" aria-hidden="true" />
        <div className="hero-copy">
          <span className="hero-tag"><i /> GAMESHOW CÔNG ĐOÀN</span>
          <h1 id="hero-title">MAZE <em>DUEL</em></h1>
          <p className="hero-subtitle">{vi.tagline}</p>
          <p className="hero-description">Tìm đường, thu thập ba chìa khóa và cán đích.<br className="wide-break" /> Luyện tập với bot, đấu giao hữu hoặc tranh tài trong giải.</p>
          <div className="hero-actions flex flex-wrap items-center">
            <a className="btn btn-primary" href={practiceLink}><Play size={17} fill="currentColor" /> Chơi luyện tập <ArrowRight className="cta-arrow" size={17} /></a>
            <a className="btn btn-outline" href={tournamentLink}><Trophy size={17} /> Xem giải đấu</a>
          </div>
        </div>
      </section>
      <section className="difficulty-section" aria-labelledby="difficulty-title">
        <div className="section-heading">
          <div>
            <h2 id="difficulty-title">Chọn độ khó</h2>
            <p>Mỗi lượt chơi mở ra một mê cung mới.</p>
          </div>
          <span className="section-note"><Maximize size={14} /> KÍCH THƯỚC MÊ CUNG</span>
        </div>
        <div className="difficulty-grid">
          {difficultyOrder.map((difficulty) => (
            <a className={`difficulty-card tone-${difficulty}`} key={difficulty} href={difficultyLink(difficulty)}>
              <div className="card-top">
                <DifficultyIcon difficulty={difficulty} />
                <span className="size-pill">{sizes[difficulty]} × {sizes[difficulty]}</span>
              </div>
              <h3>{vi.difficulty[difficulty].name}</h3>
              <div className="card-bottom">
                <p>{vi.difficulty[difficulty].description}</p>
                <ArrowRight size={19} />
              </div>
            </a>
          ))}
        </div>
      </section>
      <div className="quick-strip">
        <span><Keyboard size={17} /> Điều khiển bằng bàn phím</span>
        <span><KeyRound size={17} /> 3 chìa khóa mỗi bên</span>
        <span><Timer size={17} /> 3 phút mỗi ván</span>
        <a href={guideLink}>Cách chơi <ArrowRight size={15} /></a>
      </div>
    </main>
  )
}

function Guide() {
  return (
    <main className="shell guide">
      <div className="guide-heading">
        <span className="hero-tag"><BookOpen size={15} /> HƯỚNG DẪN</span>
        <h1>Cách chơi</h1>
        <p>Thu đủ ba chìa khóa của mình, sau đó vào cổng ở giữa mê cung.</p>
      </div>
      <div className="guide-grid">
        <article className="surface guide-card">
          <Keyboard size={24} /><h2>Điều khiển</h2>
          <p>Dùng WASD hoặc phím mũi tên để đi. Giữ một phím để đi liên tục.</p>
          <div className="key-row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>hoặc</span><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd></div>
          <p><kbd>Esc</kbd> mở hướng dẫn trong ván. Đồng hồ vẫn chạy.</p>
        </article>
        <article className="surface guide-card">
          <KeyRound size={24} /><h2>Chìa khóa và cổng</h2>
          <p>Bạn thu chìa khóa xanh, bot thu chìa khóa cam. Có thể lấy chìa khóa theo thứ tự bất kỳ.</p>
          <p>Cổng nằm giữa bản đồ và chỉ mở khi bạn có đủ ba chìa khóa. Hai nhân vật có thể đi qua nhau.</p>
        </article>
        <article className="surface guide-card">
          <Gamepad2 size={24} /><h2>Tính kết quả</h2>
          <p>Người vào cổng trước thắng. Khi hết giờ, so số chìa khóa, quãng đường ngắn nhất còn lại, rồi thời điểm thu chìa khóa gần nhất.</p>
          <p>Ván hòa nếu cùng vào cổng trong một nhịp mô phỏng hoặc các tiêu chí đều bằng nhau.</p>
        </article>
        <article className="surface guide-card guide-items">
          <Gamepad2 size={24} /><h2>Vật phẩm và công tắc</h2>
          <p>Vật phẩm là các hình thoi màu trên bản đồ. Đi qua để nhặt vào ô 1 hoặc 2 (tối đa 2 món). Nhấn <kbd>Space</kbd> để dùng món ở ô đang chọn; nếu ô đó trống, Space dùng món ở ô còn lại. Phím <kbd>1</kbd>/<kbd>2</kbd> đổi ô. Mỗi món dùng một lần, giữa hai lần dùng cách nhau 1 giây.</p>
          <ItemGuide />
        </article>
      </div>
      <a className="btn btn-primary" href={practiceLink}><Play size={17} fill="currentColor" /> Chơi luyện tập <ArrowRight size={17} /></a>
    </main>
  )
}

export default function App() {
  const [route, setRoute] = useState(readPage)
  useEffect(() => {
    function navigate() {
      setRoute(readPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  return (
    <>
      <Header page={route.page} />
      {route.page === 'home' && <Home />}
      {route.page === 'practice' && <Practice key={route.difficulty} initialDifficulty={route.difficulty} />}
      {route.page === 'friendly' && <Suspense fallback={<p className="shell friendly-connecting" role="status">Đang mở giao hữu…</p>}><Friendly requestedCode={route.code} /></Suspense>}
      {route.page === 'match' && <Suspense fallback={<p className="shell friendly-connecting" role="status">Đang mở trận đấu…</p>}>
        <Friendly key={route.match} requestedCode="" matchId={route.match} tournamentId={route.tournament} />
      </Suspense>}
      {route.page === 'tournament' && <Suspense fallback={<p className="shell friendly-connecting" role="status">Đang tải giải đấu…</p>}>
        <Tournament id={route.tournament} tab={route.tab} />
      </Suspense>}
      {route.page === 'account' && <Suspense fallback={<p className="shell friendly-connecting" role="status">Đang tải tài khoản…</p>}>
        <Account returnTo={route.destination} />
      </Suspense>}
      {route.page === 'operations' && <Suspense fallback={<p className="shell friendly-connecting">Đang tải điều hành…</p>}>
        <Operations key={route.tournament} id={route.tournament} />
      </Suspense>}
      {(route.page === 'watch' || route.page === 'replay') && <Suspense fallback={<p className="shell friendly-connecting">Đang tải trận…</p>}>
        {route.page === 'watch' ? <Watch key={route.match} match={route.match} tournament={route.tournament} /> :
          <Replay key={route.match} match={route.match} tournament={route.tournament} />}
      </Suspense>}
      {route.page === 'guide' && <Guide />}
      {route.page !== 'practice' && route.page !== 'friendly' && route.page !== 'match' && (
        <footer className="site-footer">
          <div className="shell"><span><Mark /> MAZE DUEL</span><span>Đại chiến mê cung · Gameshow Công đoàn</span><a href="#top" aria-label="Về đầu trang" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}><ArrowUp size={15} /></a></div>
        </footer>
      )}
    </>
  )
}
