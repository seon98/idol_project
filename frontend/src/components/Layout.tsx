import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Ticket,
  BookHeart,
  Bell,
  CalendarDays,
  Compass,
  Heart,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  PenLine,
  Radio,
  Search,
  Settings,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useFollows } from '../lib/hooks'
import type { Artist, NotificationPage, Page } from '../lib/types'
import { Avatar } from './ui'
import { useToast } from './toast-context'

const currentYear = new Date().getFullYear()
const navigation = [
  { to: '/', label: '홈', icon: Home },
  { to: '/artists', label: '아티스트 탐색', icon: Compass },
  { to: '/lounges', label: '공연 팬 라운지', icon: Ticket },
  { to: '/passport', label: '공연 패스포트', icon: BookHeart },
  { to: '/community', label: '커뮤니티', icon: MessageCircle },
  { to: '/dashboard', label: '팬덤 대시보드', icon: Sparkles },
  { to: '/feed', label: '나의 피드', icon: Radio },
  { to: '/likes', label: '좋아요한 이야기', icon: Heart },
  { to: '/calendar', label: '일정 캘린더', icon: CalendarDays },
  { to: '/notifications', label: '알림함', icon: Bell },
]
export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="STAGE 홈">
      <span className="brand-star">✦</span>STAGE
      <span className="brand-period">.</span>
    </Link>
  )
}
export function Layout() {
  const { user, authenticated, logout, loading } = useAuth()
  const [still, setStill] = useState(() => {
    try {
      return localStorage.getItem('stage.still') === 'true'
    } catch {
      return false
    }
  })
  useEffect(() => {
    document.body.classList.toggle('stage-still', still)
    try {
      localStorage.setItem('stage.still', String(still))
    } catch {
      /* Storage may be disabled. */
    }
  }, [still])
  const [menu, setMenu] = useState(false)
  const [search, setSearch] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const follows = useFollows()
  const notifications = useQuery({
    queryKey: ['notifications', 'badge'],
    queryFn: () => api<NotificationPage>('/notifications?limit=1', {}, true),
    enabled: authenticated,
    refetchInterval: 30000,
  })
  const artists = useQuery({
    queryKey: ['artists', 'sidebar'],
    queryFn: () => api<Page<Artist>>('/artists?limit=3'),
    staleTime: 60000,
  })
  const onLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/')
      toast('로그아웃되었습니다.')
    } catch (error) {
      toast((error as Error).message, true)
    } finally {
      setLoggingOut(false)
    }
  }
  return (
    <>
      <a className="skip-link" href="#main">
        본문으로 바로가기
      </a>
      <button
        className="stage-motion-toggle"
        aria-label="무대 애니메이션"
        aria-pressed={!still}
        onClick={() => setStill(!still)}
      >
        {still ? '조명 움직임 켜기' : '조명 움직임 끄기'}
      </button>
      <header className="topbar">
        <div className="topbar-inner">
          <button
            className="icon-button mobile-menu"
            aria-label="메뉴 열기"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Menu />
          </button>
          <Brand />
          <span className="topbar-tagline">YOUR FANDOM, YOUR STAGE</span>
          <form
            className="global-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              navigate('/community?search=' + encodeURIComponent(search.trim()))
            }}
          >
            <Search size={18} />
            <input
              aria-label="커뮤니티 검색"
              placeholder="어떤 이야기를 찾고 있나요?"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={200}
            />
            <kbd>↵</kbd>
          </form>
          <div className="topbar-actions">
            {authenticated && (
              <Link
                to="/notifications"
                className="notification-bell icon-button"
                aria-label={`알림함, 읽지 않은 알림 ${notifications.data?.unread_count || 0}개`}
              >
                <Bell size={20} />
                {!!notifications.data?.unread_count && (
                  <span>
                    {notifications.data.unread_count > 99
                      ? '99+'
                      : notifications.data.unread_count}
                  </span>
                )}
              </Link>
            )}
            {loading ? (
              <span className="muted">연결 중…</span>
            ) : authenticated ? (
              <Link
                to="/profile"
                className="profile-link"
                aria-label="내 프로필"
              >
                <Avatar name={user?.nickname || 'S'} url={user?.avatar_url} />
                <span>{user?.nickname || '내 프로필'}</span>
              </Link>
            ) : (
              <>
                <Link to="/login" className="text-button login-link">
                  로그인
                </Link>
                <Link to="/signup" className="button primary small">
                  함께하기 <ArrowRight size={15} />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      {menu && (
        <button
          className="menu-overlay"
          aria-label="메뉴 닫기"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="app-shell">
        <aside className={`sidebar ${menu ? 'open' : ''}`}>
          <button
            className="icon-button sidebar-close"
            aria-label="메뉴 닫기"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
          <p className="nav-caption">DISCOVER</p>
          <nav aria-label="주 메뉴">
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMenu(false)}
                className={({ isActive }) =>
                  `nav-item ${isActive ? 'active' : ''}`
                }
              >
                <item.icon size={20} />
                <span>{item.label}</span>
                {item.to === '/' && <span className="nav-dot" />}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-divider" />
          <div className="nav-caption caption-row">
            <span>MY ARTISTS</span>
            <Link to="/artists" aria-label="아티스트 더 찾기">
              +
            </Link>
          </div>
          {authenticated && follows.data?.length ? (
            <div className="followed-artists">
              {follows.data.slice(0, 5).map((artist) => (
                <Link
                  key={artist.id}
                  to={`/artists/${artist.id}`}
                  onClick={() => setMenu(false)}
                >
                  <Avatar name={artist.name} url={artist.image_url} />
                  <span>{artist.name}</span>
                  <span className="live-dot" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="follow-hint">
              <span className="hint-star">✦</span>
              <p>
                좋아하는 아티스트를
                <br />내 무대에 초대해보세요.
              </p>
              <Link to="/artists" onClick={() => setMenu(false)}>
                아티스트 찾기 <ArrowRight size={13} />
              </Link>
            </div>
          )}
          <Link
            className="button primary write-nav"
            to="/write"
            onClick={() => setMenu(false)}
          >
            <PenLine size={18} /> 이야기 쓰기
          </Link>
          <div className="sidebar-bottom">
            {user?.role === 'ADMIN' && (
              <NavLink
                className="nav-item"
                to="/admin"
                onClick={() => setMenu(false)}
              >
                <Shield size={18} /> 운영 관리
              </NavLink>
            )}
            <NavLink
              className="nav-item"
              to="/profile"
              onClick={() => setMenu(false)}
            >
              <Settings size={18} /> 내 프로필
            </NavLink>
            {authenticated && (
              <button
                className="nav-item logout-button"
                disabled={loggingOut}
                onClick={onLogout}
              >
                <LogOut size={18} /> 로그아웃
              </button>
            )}
            <p>
              © {currentYear} STAGE
              <br />
              <span>Made for the moments we love.</span>
            </p>
          </div>
        </aside>
        <main id="main" tabIndex={-1} className="main-content">
          <Outlet />
        </main>
        <aside className="right-rail">
          <div className="rail-welcome">
            <span className="eyebrow">A LITTLE CONNECTION</span>
            <div className="rail-stars">
              ✦<span>✳</span>
            </div>
            <h3>
              같은 마음이
              <br />
              모이는 곳.
            </h3>
            <p>
              좋아하는 마음 하나면 충분해요.
              <br />
              우리의 이야기를 시작해봐요.
            </p>
            <Link to={authenticated ? '/write' : '/signup'}>
              {authenticated ? '새 이야기 남기기' : 'STAGE 시작하기'}{' '}
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="rail-section">
            <div className="section-heading">
              <h3>
                <Sparkles size={16} /> 아티스트 둘러보기
              </h3>
              <Link to="/artists" aria-label="전체 아티스트 보기">
                <ArrowRight size={17} />
              </Link>
            </div>
            {artists.data?.items.length ? (
              artists.data.items.map((artist) => (
                <Link
                  className="rail-artist"
                  key={artist.id}
                  to={`/artists/${artist.id}`}
                >
                  <span className="rank" aria-hidden="true">
                    ✦
                  </span>
                  <Avatar name={artist.name} url={artist.image_url} />
                  <div>
                    <strong>{artist.name}</strong>
                    <span>{artist.follower_count.toLocaleString()}명의 팬</span>
                  </div>
                  <ArrowRight size={14} />
                </Link>
              ))
            ) : (
              <p className="rail-note">
                아티스트가 등록되면 이곳에서
                <br />
                새로운 취향을 만나보세요.
              </p>
            )}
          </div>
          <div className="community-note">
            <Users size={19} />
            <div>
              <strong>서로의 취향을 존중해요</strong>
              <p>
                다른 마음도 소중하게.
                <br />
                따뜻한 팬 문화를 함께 만들어요.
              </p>
            </div>
          </div>
          <div className="rail-footer">
            <span>음악으로 연결되는 우리</span>
            <span className="mini-brand">STAGE ✦</span>
          </div>
        </aside>
      </div>
    </>
  )
}
