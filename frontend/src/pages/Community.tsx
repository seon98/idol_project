import { categories } from '../lib/features'
import { ArrowRight, PenLine, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, allItems, query } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import type { Artist, Page, Post } from '../lib/types'
import { PostCard } from '../components/Cards'
import {
  Empty,
  ErrorState,
  Loading,
  LoginPrompt,
  PageHeading,
  Pagination,
} from '../components/ui'

export function Community({
  mode = 'all',
}: {
  mode?: 'all' | 'feed' | 'likes'
}) {
  const { authenticated } = useAuth()
  const [params, setParams] = useSearchParams()
  const artistId = params.get('artist') || ''
  const artists = useQuery({
    queryKey: ['artists', 'select'],
    queryFn: () => allItems<Artist>('/artists'),
    enabled: mode === 'all',
  })
  const category = params.get('category') || ''
  const search = params.get('search') || ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const privatePage = mode !== 'all'
  const posts = useQuery({
    queryKey: [
      privatePage ? 'private-posts' : 'posts',
      mode,
      search,
      category,
      artistId,
      page,
    ],
    queryFn: () =>
      api<Page<Post>>(
        (mode === 'all' ? '/posts' : `/users/me/${mode}`) +
          query({
            artist_id: mode === 'all' && artistId ? artistId : undefined,
            limit: 10,
            offset: (page - 1) * 10,
            search: mode === 'all' ? search : undefined,
            category: mode === 'all' && category ? category : undefined,
          }),
        {},
        privatePage,
      ),
    enabled: !privatePage || authenticated,
  })
  const content = {
    all: [
      'OUR STORIES',
      '커뮤니티',
      '좋아하는 마음을 나누면, 이야기가 시작돼요.',
    ],
    feed: [
      'JUST FOR YOU',
      '나의 피드',
      '내가 팔로우한 아티스트의 새로운 이야기를 만나보세요.',
    ],
    likes: [
      'SAVED WITH LOVE',
      '좋아요한 이야기',
      '다시 읽고 싶은 순간들을 모아두었어요.',
    ],
  }[mode]
  const changePage = (next: number) => {
    setParams({
      ...(artistId ? { artist: artistId } : {}),
      ...(search ? { search } : {}),
      ...(category ? { category } : {}),
      page: String(next),
    })
    window.scrollTo(0, 0)
  }
  return (
    <>
      <PageHeading
        eyebrow={content[0]}
        title={content[1]}
        description={content[2]}
        action={
          <Link className="button primary" to="/write">
            <PenLine size={17} /> 이야기 쓰기
          </Link>
        }
      />
      {mode === 'all' && (
        <form
          className="search-bar"
          onSubmit={(e) => {
            e.preventDefault()
            const value = String(
              new FormData(e.currentTarget).get('search') || '',
            ).trim()
            setParams({
              ...(artistId ? { artist: artistId } : {}),
              ...(category ? { category } : {}),
              ...(value ? { search: value } : {}),
            })
          }}
        >
          <Search size={19} />
          <input
            aria-label="게시글 제목 검색"
            maxLength={200}
            key={search}
            name="search"
            defaultValue={search}
            placeholder="지금 만나고 싶은 이야기는?"
          />
          <button className="button dark small">검색</button>
        </form>
      )}
      {mode === 'all' && (
        <nav className="filter-chips" aria-label="게시글 분류">
          <button
            type="button"
            className={!category ? 'selected' : ''}
            onClick={() =>
              setParams({
                ...(artistId ? { artist: artistId } : {}),
                ...(search ? { search } : {}),
              })
            }
          >
            전체
          </button>
          {Object.entries(categories).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={category === value ? 'selected' : ''}
              onClick={() =>
                setParams({
                  category: value,
                  ...(artistId ? { artist: artistId } : {}),
                  ...(search ? { search } : {}),
                })
              }
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {mode === 'all' && (
        <label className="calendar-filter">
          아티스트
          <select
            aria-label="게시글 아티스트 필터"
            value={artistId}
            onChange={(e) =>
              setParams({
                ...(e.target.value ? { artist: e.target.value } : {}),
                ...(search ? { search } : {}),
                ...(category ? { category } : {}),
              })
            }
          >
            <option value="">전체 아티스트</option>
            {artists.data?.map((artist) => (
              <option key={artist.id} value={artist.id}>
                {artist.name}
              </option>
            ))}
          </select>
          {artists.isError && (
            <ErrorState
              error={artists.error}
              retry={() => void artists.refetch()}
            />
          )}
        </label>
      )}
      <div className="content-tabs">
        <Link className={mode === 'all' ? 'selected' : ''} to="/community">
          모든 이야기
        </Link>
        <Link className={mode === 'feed' ? 'selected' : ''} to="/feed">
          팔로잉
        </Link>
        <span>{posts.data?.total ?? '—'}개의 이야기</span>
      </div>
      {privatePage && !authenticated ? (
        <LoginPrompt />
      ) : posts.isPending ? (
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
              title={
                search
                  ? '일치하는 이야기가 없어요'
                  : mode === 'feed'
                    ? '나만의 피드를 채워보세요'
                    : mode === 'likes'
                      ? '마음에 드는 이야기를 찾아보세요'
                      : '첫 이야기를 기다리고 있어요'
              }
              description={
                search
                  ? '다른 검색어로 다시 찾아보세요.'
                  : mode === 'feed'
                    ? '좋아하는 아티스트를 팔로우하면 이곳에 이야기가 모여요.'
                    : mode === 'likes'
                      ? '이야기의 하트를 누르면 이곳에 모아둘 수 있어요.'
                      : '오늘 마음에 남은 순간을 함께 나눠주세요.'
              }
              action={
                <Link
                  to={
                    mode === 'feed'
                      ? '/artists'
                      : mode === 'likes'
                        ? '/community'
                        : '/write'
                  }
                  className="button secondary"
                >
                  {mode === 'feed'
                    ? '아티스트 찾기'
                    : mode === 'likes'
                      ? '이야기 둘러보기'
                      : '이야기 쓰기'}{' '}
                  <ArrowRight size={16} />
                </Link>
              }
            />
          )}
          <Pagination
            page={page}
            total={posts.data.total}
            limit={10}
            onChange={changePage}
          />
        </>
      )}
    </>
  )
}
