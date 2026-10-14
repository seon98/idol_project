import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CalendarDays,
  Ticket,
  Users,
  MessageCircle,
  Plus,
  Music2,
} from 'lucide-react'
import { api, allItems, json, query } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { date } from '../lib/hooks'
import type { Lounge, Page, Post } from '../lib/types'
import { PostCard } from '../components/Cards'
import {
  Empty,
  ErrorState,
  Loading,
  PageHeading,
  Pagination,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

export function Lounges() {
  const [now] = useState(() => Date.now())
  const [period, setPeriod] = useState('upcoming')
  const [page, setPage] = useState(1)
  const { user } = useAuth()
  const items = useQuery({
    queryKey: ['lounges', period, page],
    queryFn: () =>
      api<Page<Lounge>>(
        '/lounges' +
          query({
            period: period || undefined,
            limit: 12,
            offset: (page - 1) * 12,
          }),
      ),
  })
  return (
    <>
      <PageHeading
        eyebrow="BEFORE THE LIGHTS GO DOWN"
        title="공연 팬 라운지"
        description="같은 무대를 기다리는 사람들. 준비부터 마지막 앙코르까지 함께해요."
        action={
          <Link className="button secondary small" to="/calendar">
            <CalendarDays size={16} /> 공연 일정
          </Link>
        }
      />
      <div className="experience-banner">
        <Ticket size={32} />
        <div>
          <strong>한 공연, 하나의 라운지.</strong>
          <p>
            공연마다 모여 준비물과 질문을 나누고, 끝난 뒤에는 사진과 후기를
            남겨요.
          </p>
        </div>
      </div>
      <nav className="filter-chips" aria-label="공연 기간">
        {[
          ['upcoming', '다가오는 공연'],
          ['past', '지난 공연'],
          ['', '전체 공연'],
        ].map(([key, label]) => (
          <button
            className={period === key ? 'selected' : ''}
            key={key}
            onClick={() => {
              setPeriod(key)
              setPage(1)
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {items.isPending ? (
        <Loading />
      ) : items.isError ? (
        <ErrorState error={items.error} retry={() => void items.refetch()} />
      ) : (
        <>
          {items.data.items.length ? (
            <div className="lounge-grid">
              {items.data.items.map((item) => (
                <Link
                  className="lounge-ticket"
                  to={`/lounges/${item.id}`}
                  key={item.id}
                >
                  <div className="ticket-topline">
                    <span>
                      {new Date(item.starts_at).getTime() > now
                        ? 'UPCOMING'
                        : 'ENCORE'}
                    </span>
                    <Ticket size={20} />
                  </div>
                  <span className="ticket-artist">{item.artist_name}</span>
                  <h2>{item.title}</h2>
                  <p>
                    {date(item.starts_at)} · {item.location || '장소 미정'}
                  </p>
                  <div className="ticket-perforation" />
                  <div className="ticket-footer">
                    <span>
                      <Users size={15} />
                      {item.member_count}명 참여
                    </span>
                    <span>
                      <MessageCircle size={15} />
                      {item.post_count}개의 이야기
                    </span>
                    <ArrowRight size={18} />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="다음 무대의 라운지를 준비 중이에요"
              description="관리자가 캘린더에 공연 일정을 등록하면 라운지가 열립니다."
              action={
                user?.role === 'ADMIN' ? (
                  <Link to="/calendar" className="button primary">
                    공연 등록하기
                  </Link>
                ) : (
                  <Link to="/calendar" className="button secondary">
                    캘린더 둘러보기
                  </Link>
                )
              }
            />
          )}
          <Pagination
            total={items.data.total}
            page={page}
            limit={12}
            onChange={setPage}
          />
        </>
      )}
    </>
  )
}
export function LoungeDetail() {
  const [now] = useState(() => Date.now())
  const id = Number(useParams().id)
  const { authenticated } = useAuth()
  const cache = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState('')
  const event = useQuery({
    queryKey: ['lounge', id],
    queryFn: () => api<Lounge>(`/lounges/${id}`),
    retry: false,
  })
  const joined = useQuery({
    queryKey: ['my-lounges'],
    queryFn: () => allItems<Lounge>('/users/me/lounges'),
    enabled: authenticated,
  })
  const posts = useQuery({
    queryKey: ['posts', 'lounge', id, page, category],
    queryFn: () =>
      api<Page<Post>>(
        '/posts' +
          query({
            event_id: id,
            category: category || undefined,
            limit: 10,
            offset: (page - 1) * 10,
          }),
      ),
    enabled: !!event.data,
  })
  const member = authenticated && !!joined.data?.some((e) => e.id === id)
  if (event.isPending) return <Loading />
  if (event.isError)
    return <ErrorState error={event.error} retry={() => void event.refetch()} />
  const data = event.data
  return (
    <>
      <Link className="back-link" to="/lounges">
        ← 모든 공연 라운지
      </Link>
      <section className="lounge-stage">
        <p className="lounge-phase">
          {new Date(data.starts_at).getTime() > now
            ? 'BEFORE · 함께 무대를 준비해요'
            : 'AFTER · 앙코르 뒤의 추억을 나눠요'}
        </p>
        <span className="eyebrow">{data.artist_name} · FAN LOUNGE</span>
        <h1>{data.title}</h1>
        <p>
          {date(data.starts_at)} · {data.location || '장소 미정'}
        </p>
        <div className="lounge-actions">
          <span>
            <Users size={17} /> {data.member_count}명과 함께하는 무대
          </span>
          {authenticated ? (
            <button
              className={`button ${member ? 'secondary' : 'primary'}`}
              disabled={busy || joined.isPending || joined.isError}
              onClick={async () => {
                setBusy(true)
                try {
                  await api(
                    `/lounges/${id}/join`,
                    json(member ? 'DELETE' : 'PUT'),
                    true,
                  )
                  await Promise.all([
                    cache.invalidateQueries({ queryKey: ['my-lounges'] }),
                    cache.invalidateQueries({ queryKey: ['lounge', id] }),
                    cache.invalidateQueries({ queryKey: ['lounges'] }),
                  ])
                  toast(
                    member
                      ? '라운지에서 나왔습니다.'
                      : '라운지에 참여했습니다.',
                  )
                } catch (e) {
                  toast((e as Error).message, true)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy && <Spinner />}
              {member ? '라운지 나가기' : '라운지 참여'}
            </button>
          ) : (
            <Link
              className="button primary"
              to="/login"
              state={{ from: `/lounges/${id}` }}
            >
              로그인하고 참여
            </Link>
          )}
        </div>
      </section>
      {joined.isError && authenticated && (
        <ErrorState error={joined.error} retry={() => void joined.refetch()} />
      )}
      <div className="experience-shortcuts">
        <Link
          to={`/calendar?event=${id}&month=${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).format(new Date(data.starts_at))}`}
        >
          <CalendarDays />
          일정 자세히 보기 <ArrowRight size={16} />
        </Link>
        <Link to={`/passport?event=${id}`}>
          <Ticket />
          공연을 내 패스포트에 <ArrowRight size={16} />
        </Link>
      </div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">OUR SHARED MOMENTS</span>
          <h2>무대를 함께 나누는 이야기</h2>
        </div>
        {member && (
          <Link
            className="button primary small"
            to={`/write?event=${id}&artist=${data.artist_id}`}
          >
            <Plus size={16} />
            라운지 글쓰기
          </Link>
        )}
      </div>
      <nav className="filter-chips" aria-label="라운지 이야기 분류">
        {[
          ['', '전체'],
          ['free', '기대평 · 질문'],
          ['info', '준비 정보'],
          ['review', '공연 후기'],
          ['fanart', '팬아트'],
        ].map(([key, label]) => (
          <button
            className={category === key ? 'selected' : ''}
            key={key}
            onClick={() => {
              setCategory(key)
              setPage(1)
            }}
          >
            {label}
          </button>
        ))}
      </nav>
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
              title="이 무대의 첫 이야기를 기다려요"
              description="라운지에 참여하고 기대되는 곡, 궁금한 점, 준비물을 함께 나눠주세요."
              action={<Music2 size={26} />}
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
    </>
  )
}
