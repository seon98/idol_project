import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { NotificationPage, Page, Post } from '../lib/types'
import { PersonalHub } from '../components/PersonalHub'
import { PostCard } from '../components/Cards'
import { Loading, ErrorState, Empty, PageHeading } from '../components/ui'

export function Dashboard() {
  const posts = useQuery({
    queryKey: ['private-posts', 'dashboard'],
    queryFn: () => api<Page<Post>>('/users/me/feed?limit=5', {}, true),
  })
  const notices = useQuery({
    queryKey: ['notifications', 'dashboard'],
    queryFn: () =>
      api<NotificationPage>(
        '/notifications?unread_only=true&limit=3',
        {},
        true,
      ),
    refetchInterval: 30000,
  })
  return (
    <>
      <PageHeading
        eyebrow="YOUR FANDOM IN ONE PLACE"
        title="나의 팬덤 대시보드"
        description="팔로우한 아티스트의 소식과 기대되는 무대, 놓치지 않을 알림을 한곳에서."
      />
      <section className="panel dashboard-notices">
        <h2>
          읽지 않은 소식{' '}
          <span className="count-badge">
            {notices.data?.unread_count ?? '—'}
          </span>
        </h2>
        {notices.isPending ? (
          <Loading />
        ) : notices.isError ? (
          <ErrorState error={notices.error} />
        ) : notices.data.items.length ? (
          notices.data.items.map((item) => (
            <Link key={item.id} className="hub-row" to="/notifications">
              <strong>{item.title}</strong>
              <small>{item.message}</small>
            </Link>
          ))
        ) : (
          <p>모든 소식을 확인했어요.</p>
        )}
        <Link className="text-button" to="/notifications">
          알림함 보기 →
        </Link>
      </section>
      <PersonalHub />
      <section className="content-section">
        <div className="section-heading">
          <h2>팔로잉 아티스트의 최근 이야기</h2>
          <Link to="/feed" className="text-button">
            피드 전체 보기 →
          </Link>
        </div>
        {posts.isPending ? (
          <Loading />
        ) : posts.isError ? (
          <ErrorState error={posts.error} />
        ) : posts.data.items.length ? (
          <div className="post-list">
            {posts.data.items.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        ) : (
          <Empty
            title="내 취향의 피드를 채워보세요"
            description="좋아하는 아티스트를 팔로우하면 소식이 모입니다."
            action={
              <Link className="button secondary" to="/artists">
                아티스트 찾기
              </Link>
            }
          />
        )}
      </section>
    </>
  )
}
