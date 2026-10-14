import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, Heart } from 'lucide-react'
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { api, json } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { Brand } from '../components/Layout'
import { ErrorState, Loading, Spinner } from '../components/ui'

export function RequireAuth() {
  const { authenticated, loading, error } = useAuth()
  const location = useLocation()
  if (!authenticated)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    )
  if (loading) return <Loading text="로그인 정보를 확인하고 있어요" />
  if (error)
    return <ErrorState error={error} retry={() => window.location.reload()} />
  return <Outlet />
}
export function RequireAdmin() {
  const { user } = useAuth()
  return user?.role === 'ADMIN' ? (
    <Outlet />
  ) : (
    <div className="empty-state">
      <h2>관리자만 이용할 수 있는 페이지예요.</h2>
      <Link className="button secondary" to="/">
        홈으로 돌아가기
      </Link>
    </div>
  )
}
export function AuthPage({ signup = false }: { signup?: boolean }) {
  const { login, authenticated } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const target = from?.startsWith('/') && !from.startsWith('//') ? from : '/'
  if (authenticated) return <Navigate to={target} replace />
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (signup && !created) {
        await api(
          '/auth/signup',
          json('POST', { email, password, nickname: nickname.trim() }),
        )
        setCreated(true)
      }
      await login(email, password)
      navigate(target, { replace: true })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Brand />
        <span className="eyebrow">A PLACE TO BELONG</span>
        <h2>
          좋아하는 마음,
          <br />
          여기서는
          <br />
          <span>마음껏.</span>
        </h2>
        <p>
          같은 노래에 설레고,
          <br />
          같은 순간을 기억하는 우리.
          <br />
          당신의 자리가 준비되어 있어요.
        </p>
        <div className="auth-art" aria-hidden="true">
          <div className="auth-disc">✦</div>
          <span className="auth-flower">✳</span>
          <span className="auth-heart">
            <Heart size={34} />
          </span>
        </div>
        <span className="auth-story-footer">YOUR FANDOM, YOUR STAGE.</span>
      </section>
      <section className="auth-form-section">
        <span className="eyebrow">
          {signup ? 'JOIN THE STAGE' : 'WELCOME BACK'}
        </span>
        <h1>
          {signup ? '우리의 무대에 함께해요' : '다시 만나서 반가워요'}
          <span className="orange-dot">.</span>
        </h1>
        <p>
          {signup
            ? '나만의 취향으로 이야기를 시작해보세요.'
            : '당신이 좋아하는 이야기가 기다리고 있어요.'}
        </p>
        <form className="form" onSubmit={submit}>
          {signup && (
            <label>
              닉네임
              <input
                required
                minLength={2}
                maxLength={50}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="STAGE에서 사용할 이름"
                autoComplete="nickname"
                disabled={created}
              />
            </label>
          )}
          <label>
            이메일
            <input
              type="email"
              required
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </label>
          <label>
            비밀번호
            <div className="password-field">
              <input
                required
                type={show ? 'text' : 'password'}
                minLength={signup ? 8 : 1}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  signup ? '8자 이상의 비밀번호' : '비밀번호를 입력해주세요'
                }
                autoComplete={signup ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {created && (
            <p className="success-note">
              회원가입이 완료되었습니다. 로그인 정보를 확인해주세요.
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary full-width" disabled={busy}>
            {busy ? <Spinner /> : <ArrowRight size={18} />}
            {signup && !created ? '가입하고 시작하기' : '로그인'}
          </button>
        </form>
        {!signup && (
          <Link className="text-button" to="/forgot-password">
            비밀번호를 잊으셨나요?
          </Link>
        )}
        <p className="auth-switch">
          {signup ? '이미 STAGE 멤버인가요?' : '아직 STAGE가 처음인가요?'}{' '}
          <Link to={signup ? '/login' : '/signup'} state={{ from: target }}>
            {signup ? '로그인' : '회원가입'}
          </Link>
        </p>
        <p className="auth-footnote">
          서로의 취향을 존중하는 따뜻한 공간, STAGE.
        </p>
      </section>
    </div>
  )
}
