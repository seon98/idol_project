import { PersonalHub } from '../components/PersonalHub'
import { useState } from 'react'
import { ArrowRight, Heart, Radio, Users } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, json, query } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { date, useAuthor, useFollows, useLikes } from '../lib/hooks'
import type { Page, Post, User, PublicUser } from '../lib/types'
import { ArtistCard, PostCard } from '../components/Cards'
import {
  Avatar,
  Empty,
  ErrorState,
  Loading,
  Modal,
  PageHeading,
  Pagination,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

export function Profile() {
  const { user } = useAuth()
  const toast = useToast()
  const cache = useQueryClient()
  const [verifying, setVerifying] = useState(false)
  const blocks = useQuery({
    queryKey: ['blocks'],
    queryFn: () =>
      api<Page<PublicUser>>('/users/me/blocks?limit=100', {}, true),
  })
  const [tab, setTab] = useState('posts')
  const [page, setPage] = useState(1)
  const [edit, setEdit] = useState(false)
  const follows = useFollows()
  const likes = useLikes()
  const posts = useQuery({
    queryKey: ['posts', 'mine', user?.id, page],
    queryFn: () =>
      api<Page<Post>>(
        '/posts' +
          query({ author_id: user?.id, limit: 10, offset: (page - 1) * 10 }),
      ),
    enabled: !!user,
  })
  if (!user) return <Loading />
  return (
    <>
      <PageHeading
        eyebrow="YOUR OWN LITTLE STAGE"
        title="나의 STAGE"
        description="좋아하는 마음으로 채워가는 나만의 공간."
      />
      <section className="profile-card panel">
        <span className="profile-decor" aria-hidden="true">
          ✳
        </span>
        <Avatar name={user.nickname} url={user.avatar_url} size="large" />
        <h2>{user.nickname}</h2>
        <p>{user.bio || '당신의 취향을 소개해보세요.'}</p>
        <span className="profile-email">{user.email}</span>
        <button
          className="text-button"
          disabled={user.email_verified || verifying}
          onClick={async () => {
            setVerifying(true)
            try {
              await api('/auth/email-verification/request', json('POST'), true)
              toast(
                '인증 메일을 보냈습니다. 로컬 개발에서는 .local-mail을 확인하세요.',
              )
            } catch (e) {
              toast((e as Error).message, true)
            } finally {
              setVerifying(false)
            }
          }}
        >
          {user.email_verified ? '이메일 인증 완료' : '이메일 인증 안내 받기'}
        </button>
        <button
          className="button secondary small"
          onClick={() => setEdit(true)}
        >
          프로필 편집
        </button>
        <div className="profile-stats">
          <div>
            <Users size={16} />
            <strong>{follows.data?.length ?? '—'}</strong>
            <span>팔로잉 아티스트</span>
          </div>
          <div>
            <Radio size={16} />
            <strong>{posts.data?.total ?? '—'}</strong>
            <span>내 이야기</span>
          </div>
          <div>
            <Heart size={16} />
            <strong>{likes.data?.length ?? '—'}</strong>
            <span>좋아요</span>
          </div>
        </div>
      </section>
      <PersonalHub />
      <details className="panel blocked-users">
        <summary>차단한 사용자 관리</summary>
        {blocks.isError ? (
          <ErrorState error={blocks.error} />
        ) : (
          blocks.data?.items.map((person) => (
            <div className="hub-row" key={person.id}>
              <strong>{person.nickname}</strong>
              <button
                className="text-button"
                onClick={async () => {
                  try {
                    await api(`/users/${person.id}/block`, json('DELETE'), true)
                    await cache.invalidateQueries({ queryKey: ['blocks'] })
                    await cache.invalidateQueries({ queryKey: ['posts'] })
                    toast('차단을 해제했습니다.')
                  } catch (e) {
                    toast((e as Error).message, true)
                  }
                }}
              >
                차단 해제
              </button>
            </div>
          ))
        )}
        {blocks.data?.total === 0 && <p>차단한 사용자가 없습니다.</p>}
      </details>
      <div className="content-tabs">
        <button
          className={tab === 'posts' ? 'selected' : ''}
          onClick={() => setTab('posts')}
        >
          내 이야기
        </button>
        <button
          className={tab === 'artists' ? 'selected' : ''}
          onClick={() => setTab('artists')}
        >
          나의 아티스트
        </button>
        <Link to="/likes">
          좋아요한 이야기 <ArrowRight size={14} />
        </Link>
      </div>
      {tab === 'posts' ? (
        posts.isPending ? (
          <Loading />
        ) : posts.isError ? (
          <ErrorState error={posts.error} />
        ) : (
          <>
            {posts.data.items.length ? (
              <div className="post-list">
                {posts.data.items.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
            ) : (
              <Empty
                title="아직 남긴 이야기가 없어요"
                description="첫 번째 이야기로 나만의 무대를 채워보세요."
                action={
                  <Link className="button secondary" to="/write">
                    이야기 쓰기
                  </Link>
                }
              />
            )}
            <Pagination
              total={posts.data.total}
              page={page}
              limit={10}
              onChange={setPage}
            />
          </>
        )
      ) : follows.isPending ? (
        <Loading />
      ) : follows.isError ? (
        <ErrorState error={follows.error} />
      ) : follows.data?.length ? (
        <div className="artist-grid">
          {follows.data.map((artist) => (
            <ArtistCard key={artist.id} artist={artist} />
          ))}
        </div>
      ) : (
        <Empty
          title="내 마음의 아티스트를 찾아보세요"
          description="팔로우한 아티스트가 이곳에 모여요."
          action={
            <Link to="/artists" className="button secondary">
              아티스트 탐색
            </Link>
          }
        />
      )}
      <AccountSettings />
      {edit && <ProfileEdit user={user} onClose={() => setEdit(false)} />}
    </>
  )
}
function ProfileEdit({ user, onClose }: { user: User; onClose: () => void }) {
  const [nickname, setNickname] = useState(user.nickname)
  const [bio, setBio] = useState(user.bio)
  const [avatar, setAvatar] = useState(user.avatar_url)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const toast = useToast()
  return (
    <Modal
      title="프로필 편집"
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            await api(
              '/users/me',
              json('PATCH', {
                nickname: nickname.trim(),
                bio,
                avatar_url: avatar || null,
              }),
              true,
            )
            await Promise.all([
              cache.invalidateQueries({ queryKey: ['me'] }),
              cache.invalidateQueries({ queryKey: ['author', user.id] }),
            ])
            toast('프로필을 저장했습니다.')
            onClose()
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          닉네임
          <input
            required
            minLength={2}
            maxLength={50}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
        </label>
        <label>
          소개
          <textarea
            rows={4}
            maxLength={1000}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="나의 취향을 들려주세요"
          />
        </label>
        <label>
          프로필 이미지 URL
          <input
            type="url"
            pattern="https?://.*"
            maxLength={2048}
            value={avatar}
            onChange={(e) => setAvatar(e.target.value)}
            placeholder="https://…"
          />
          <small>이미지의 웹 주소를 입력해주세요.</small>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={onClose}
          >
            취소
          </button>
          <button className="button primary" disabled={busy}>
            {busy && <Spinner />}저장하기
          </button>
        </div>
      </form>
    </Modal>
  )
}
function AccountSettings() {
  const [mode, setMode] = useState<'password' | 'deactivate' | null>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { forget } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const open = (value: 'password' | 'deactivate') => {
    setMode(value)
    setCurrent('')
    setNext('')
    setConfirm('')
    setError('')
  }
  return (
    <>
      <section className="account-settings">
        <h3>계정 설정</h3>
        <button className="text-button" onClick={() => open('password')}>
          비밀번호 변경 <ArrowRight size={14} />
        </button>
        <button
          className="text-button danger-text"
          onClick={() => open('deactivate')}
        >
          계정 비활성화
        </button>
      </section>
      {mode && (
        <Modal
          title={
            mode === 'password' ? '비밀번호 변경' : '계정을 비활성화할까요?'
          }
          onClose={() => {
            if (!busy) setMode(null)
          }}
        >
          <p className="modal-description">
            {mode === 'password'
              ? '변경 후 모든 기기에서 로그아웃됩니다. 새 비밀번호로 다시 로그인해주세요.'
              : '더 이상 로그인할 수 없으며 기존 게시글과 댓글은 남습니다.'}
          </p>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (mode === 'password' && next !== confirm) {
                setError('새 비밀번호가 서로 일치하지 않습니다.')
                return
              }
              setBusy(true)
              setError('')
              try {
                await api(
                  mode === 'password' ? '/users/me/password' : '/users/me',
                  json(mode === 'password' ? 'POST' : 'DELETE', {
                    current_password: current,
                    ...(mode === 'password' ? { new_password: next } : {}),
                  }),
                  true,
                )
                forget()
                toast(
                  mode === 'password'
                    ? '비밀번호를 변경했습니다. 다시 로그인해주세요.'
                    : '계정을 비활성화했습니다.',
                )
                navigate('/login')
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <label>
              현재 비밀번호
              <input
                type="password"
                required
                maxLength={128}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
              />
            </label>
            {mode === 'password' && (
              <>
                <label>
                  새 비밀번호
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={next}
                    onChange={(e) => setNext(e.target.value)}
                    autoComplete="new-password"
                  />
                </label>
                <label>
                  새 비밀번호 확인
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                  />
                </label>
              </>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setMode(null)}
              >
                취소
              </button>
              <button
                className={`button ${mode === 'password' ? 'primary' : 'danger'}`}
                disabled={busy}
              >
                {busy && <Spinner />}
                {mode === 'password' ? '비밀번호 변경' : '계정 비활성화'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
export function PublicProfile() {
  const id = Number(useParams().id)
  const user = useAuthor(id)
  const [page, setPage] = useState(1)
  const posts = useQuery({
    queryKey: ['posts', 'member', id, page],
    queryFn: () =>
      api<Page<Post>>(
        '/posts' + query({ author_id: id, limit: 10, offset: (page - 1) * 10 }),
      ),
    enabled: !!user.data,
  })
  if (user.isPending) return <Loading />
  if (user.isError) return <ErrorState error={user.error} />
  return (
    <>
      <section className="profile-card panel">
        <Avatar
          name={user.data.nickname}
          url={user.data.avatar_url}
          size="large"
        />
        <h1>{user.data.nickname}</h1>
        <p>{user.data.bio || '좋아하는 마음을 나누는 STAGE 멤버'}</p>
        <span className="muted">
          {date(user.data.created_at)}부터 함께했어요
        </span>
      </section>
      <section className="content-section">
        <div className="section-heading">
          <h2>이 멤버의 이야기</h2>
        </div>
        {posts.isPending ? (
          <Loading />
        ) : posts.isError ? (
          <ErrorState error={posts.error} />
        ) : (
          <>
            {posts.data.items.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
            {!posts.data.items.length && (
              <Empty
                title="아직 남긴 이야기가 없어요"
                description="새로운 이야기를 기다려주세요."
              />
            )}
            <Pagination
              total={posts.data.total}
              page={page}
              limit={10}
              onChange={setPage}
            />
          </>
        )}
      </section>
    </>
  )
}
