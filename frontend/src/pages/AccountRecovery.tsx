import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, json } from '../lib/api'
import { Brand } from '../components/Layout'
import { Spinner } from '../components/ui'

export function AccountRecovery({
  mode,
}: {
  mode: 'request' | 'reset' | 'verify'
}) {
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const title =
    mode === 'request'
      ? '비밀번호를 잊으셨나요?'
      : mode === 'reset'
        ? '새 비밀번호 설정'
        : '이메일 인증'
  return (
    <main className="recovery-page">
      <Brand />
      <section className="panel recovery-card">
        <span className="eyebrow">BACK TO YOUR STAGE</span>
        <h1>{title}</h1>
        {done ? (
          <>
            <p role="status">
              {mode === 'request'
                ? '가입된 이메일이라면 재설정 안내를 보냈습니다. 로컬 개발에서는 .local-mail 메일함을 확인하세요.'
                : mode === 'reset'
                  ? '비밀번호를 변경했습니다. 모든 기기에서 로그아웃되었습니다.'
                  : '이메일 인증이 완료되었습니다.'}
            </p>
            <Link className="button primary" to="/login">
              로그인하기
            </Link>
          </>
        ) : (
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setError('')
              try {
                if (mode === 'request')
                  await api(
                    '/auth/password-reset/request',
                    json('POST', { email }),
                    false,
                  )
                else if (mode === 'reset') {
                  if (password !== confirm)
                    throw new Error('비밀번호 확인이 일치하지 않습니다.')
                  await api(
                    '/auth/password-reset/confirm',
                    json('POST', {
                      token: params.get('token') || '',
                      new_password: password,
                    }),
                    false,
                  )
                } else
                  await api(
                    '/auth/email-verification/confirm',
                    json('POST', { token: params.get('token') || '' }),
                    false,
                  )
                setDone(true)
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {mode === 'request' ? (
              <label>
                이메일
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            ) : mode === 'reset' ? (
              <>
                <label>
                  새 비밀번호
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <label>
                  새 비밀번호 확인
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <p>메일로 받은 일회용 링크의 인증을 완료합니다.</p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy && <Spinner />}
              {mode === 'request'
                ? '재설정 안내 받기'
                : mode === 'reset'
                  ? '비밀번호 재설정'
                  : '인증 완료하기'}
            </button>
            <Link className="text-button" to="/login">
              로그인으로 돌아가기
            </Link>
          </form>
        )}
      </section>
    </main>
  )
}
