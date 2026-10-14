import { UpcomingEvents } from '../components/UpcomingEvents'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, PenLine, Search, Users } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, json, query } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useArtist } from '../lib/hooks'
import type { Artist, Page, Post } from '../lib/types'
import {
  ArtistArtwork,
  ArtistCard,
  FollowButton,
  PostCard,
} from '../components/Cards'
import {
  ConfirmButton,
  Empty,
  ErrorState,
  Loading,
  PageHeading,
  Pagination,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

export function Artists() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const search = params.get('search') || ''
  const artists = useQuery({
    queryKey: ['artists', search, page],
    queryFn: () =>
      api<Page<Artist>>(
        '/artists' + query({ limit: 12, offset: (page - 1) * 12, search }),
      ),
  })
  const { user } = useAuth()
  return (
    <>
      <PageHeading
        eyebrow="FIND YOUR FAVORITE"
        title="아티스트 탐색"
        description="당신의 하루를 빛나게 하는 아티스트를 만나보세요."
        action={
          user?.role === 'ADMIN' && (
            <Link to="/admin/artists/new" className="button primary small">
              아티스트 등록
            </Link>
          )
        }
      />
      <form
        className="search-bar"
        onSubmit={(e) => {
          e.preventDefault()
          const value = String(
            new FormData(e.currentTarget).get('search') || '',
          ).trim()
          setParams(value ? { search: value } : {})
        }}
      >
        <Search size={19} />
        <input
          aria-label="아티스트 이름 검색"
          key={search}
          name="search"
          defaultValue={search}
          maxLength={100}
          placeholder="좋아하는 아티스트의 이름을 검색해보세요"
        />
        <button className="button dark small">검색</button>
      </form>
      <div className="list-meta">
        <span>
          ALL ARTISTS <strong>{artists.data?.total ?? '—'}</strong>
        </span>
        <span>새로운 무대부터 만나보세요</span>
      </div>
      {artists.isPending ? (
        <Loading />
      ) : artists.isError ? (
        <ErrorState
          error={artists.error}
          retry={() => void artists.refetch()}
        />
      ) : (
        <>
          {artists.data.items.length ? (
            <div className="artist-grid">
              {artists.data.items.map((artist) => (
                <ArtistCard key={artist.id} artist={artist} />
              ))}
            </div>
          ) : (
            <Empty
              title={
                search
                  ? '찾는 아티스트가 아직 없어요'
                  : '새로운 아티스트를 기다리고 있어요'
              }
              description={
                search
                  ? '다른 이름으로 검색해보세요.'
                  : '아티스트가 등록되면 이곳에서 만나볼 수 있어요.'
              }
            />
          )}
          <Pagination
            total={artists.data.total}
            limit={12}
            page={page}
            onChange={(p) => {
              setParams({ ...(search ? { search } : {}), page: String(p) })
              window.scrollTo(0, 0)
            }}
          />
        </>
      )}
    </>
  )
}
export function ArtistDetail() {
  const id = Number(useParams().id)
  const artist = useArtist(id)
  const [page, setPage] = useState(1)
  const { user } = useAuth()
  const posts = useQuery({
    queryKey: ['posts', 'artist', id, page],
    enabled: Number.isSafeInteger(id) && id > 0,
    queryFn: () =>
      api<Page<Post>>(
        '/posts' + query({ artist_id: id, limit: 10, offset: (page - 1) * 10 }),
      ),
  })
  if (!Number.isSafeInteger(id) || id <= 0)
    return (
      <Empty
        title="아티스트를 찾을 수 없어요"
        description="주소를 확인해주세요."
      />
    )
  if (artist.isPending) return <Loading />
  if (artist.isError || !artist.data)
    return (
      <ErrorState error={artist.error} retry={() => void artist.refetch()} />
    )
  const data = artist.data
  return (
    <>
      <Link className="back-link" to="/artists">
        <ArrowLeft size={16} /> 아티스트 탐색
      </Link>
      <div className="artist-profile">
        <ArtistArtwork artist={data} />
        <div className="artist-profile-content">
          <span className="eyebrow">WELCOME TO THE FANDOM</span>
          <h1>
            {data.name}
            <span className="orange-dot">.</span>
          </h1>
          <span className="follower-count">
            <Users size={16} /> {data.follower_count.toLocaleString()}명의 팬이
            함께해요
          </span>
          <p>
            {data.description || '좋아하는 마음을 나누는 우리만의 무대입니다.'}
          </p>
          <div className="inline-actions">
            <FollowButton artist={data} />
            <Link className="button secondary" to={`/calendar?artist=${id}`}>
              일정 보기
            </Link>
            <Link className="button primary" to={`/write?artist=${id}`}>
              <PenLine size={16} /> 이야기 쓰기
            </Link>
            {user?.role === 'ADMIN' && (
              <Link className="text-button" to={`/admin/artists/${id}`}>
                정보 수정
              </Link>
            )}
          </div>
        </div>
      </div>
      <UpcomingEvents artistId={id} />
      <section className="content-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">OUR MOMENTS</span>
            <h2>{data.name}의 이야기</h2>
          </div>
          <span className="muted">{posts.data?.total ?? 0}개의 이야기</span>
        </div>
        {posts.isPending ? (
          <Loading />
        ) : posts.isError ? (
          <ErrorState error={posts.error} retry={() => void posts.refetch()} />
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
                title="이 무대의 첫 이야기를 남겨주세요"
                description="좋아하는 곡, 기억하고 싶은 순간. 어떤 이야기든 좋아요."
                action={
                  <Link className="button secondary" to={`/write?artist=${id}`}>
                    이야기 쓰기 <ArrowRight size={16} />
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
        )}
      </section>
    </>
  )
}
export function ArtistAdmin() {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const artists = useQuery({
    queryKey: ['artists', 'admin', page],
    queryFn: () =>
      api<Page<Artist>>(
        '/artists' + query({ limit: 20, offset: (page - 1) * 20 }),
      ),
  })
  return (
    <>
      <PageHeading
        eyebrow="MANAGE THE STAGE"
        title="아티스트 관리"
        description={`${user?.nickname || '관리자'}님, 새로운 무대를 열어주세요.`}
        action={
          <Link className="button primary" to="/admin/artists/new">
            아티스트 등록
          </Link>
        }
      />
      {artists.isPending ? (
        <Loading />
      ) : artists.isError ? (
        <ErrorState error={artists.error} />
      ) : (
        <>
          <div className="admin-list">
            {artists.data.items.map((artist) => (
              <Link key={artist.id} to={`/admin/artists/${artist.id}`}>
                <div>
                  <strong>{artist.name}</strong>
                  <span>/{artist.slug}</span>
                </div>
                <span>
                  수정하기 <ArrowRight size={16} />
                </span>
              </Link>
            ))}
          </div>
          {!artists.data.items.length && (
            <Empty
              title="첫 아티스트를 등록해주세요"
              description="이름과 소개를 입력해 새로운 무대를 열 수 있어요."
            />
          )}
          <Pagination
            total={artists.data.total}
            page={page}
            limit={20}
            onChange={setPage}
          />
        </>
      )}
    </>
  )
}
export function ArtistAdminForm() {
  const param = useParams().id
  const id = param === 'new' ? null : Number(param)
  const artist = useArtist(id)
  if (param !== 'new' && (!Number.isSafeInteger(id) || !id || id <= 0))
    return (
      <Empty
        title="아티스트를 찾을 수 없어요"
        description="주소를 확인해주세요."
      />
    )
  if (id && artist.isPending) return <Loading />
  if (id && artist.isError) return <ErrorState error={artist.error} />
  return <ArtistForm key={id || 'new'} artist={artist.data} />
}
function ArtistForm({ artist }: { artist?: Artist }) {
  const [name, setName] = useState(artist?.name || '')
  const [slug, setSlug] = useState(artist?.slug || '')
  const [description, setDescription] = useState(artist?.description || '')
  const [image, setImage] = useState(artist?.image_url || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ['artists'] }),
      cache.invalidateQueries({ queryKey: ['artist'] }),
      cache.invalidateQueries({ queryKey: ['follows'] }),
    ])
  return (
    <>
      <Link className="back-link" to="/admin/artists">
        <ArrowLeft size={16} /> 아티스트 관리
      </Link>
      <PageHeading
        eyebrow="SET THE STAGE"
        title={artist ? '아티스트 정보 수정' : '새로운 아티스트'}
        description="팬들이 만날 아티스트의 공간을 준비해주세요."
      />
      <form
        className="form panel"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            const result = await api<Artist>(
              artist ? `/artists/${artist.id}` : '/artists',
              json(artist ? 'PUT' : 'POST', {
                name: name.trim(),
                slug,
                description,
                image_url: image || null,
              }),
              true,
            )
            await refresh()
            toast('아티스트 정보를 저장했습니다.')
            navigate(`/artists/${result.id}`)
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          아티스트 이름
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          고유 주소 (slug)
          <input
            required
            maxLength={100}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="예: my-artist"
          />
          <small>소문자 영문, 숫자, 하이픈을 사용해주세요.</small>
        </label>
        <label>
          소개
          <textarea
            maxLength={10000}
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          이미지 URL
          <input
            type="url"
            maxLength={2048}
            pattern="https?://.*"
            value={image}
            onChange={(e) => setImage(e.target.value)}
            placeholder="https://…"
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          {artist && (
            <ConfirmButton
              label="아티스트 삭제"
              title="아티스트를 삭제할까요?"
              description="관련 게시글이 있는 아티스트는 삭제할 수 없습니다."
              onConfirm={async () => {
                await api(`/artists/${artist.id}`, json('DELETE'), true)
                await refresh()
                toast('아티스트를 삭제했습니다.')
                navigate('/admin/artists')
              }}
            />
          )}
          <button className="button primary" disabled={busy}>
            {busy && <Spinner />}저장하기
          </button>
        </div>
      </form>
    </>
  )
}
