import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { ErrorState, Loading, PageHeading } from '../components/ui'

interface Overview {
  active_users: number
  artists: number
  posts: number
  comments: number
  events: number
  concerts: number
  lounge_memberships: number
}
const labels: Record<keyof Overview, string> = {
  active_users: '활성 회원',
  artists: '아티스트',
  posts: '게시글',
  comments: '댓글',
  events: '전체 일정',
  concerts: '공연 라운지',
  lounge_memberships: '라운지 참여',
}
export function AdminOverview() {
  const overview = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<Overview>('/admin/overview', {}, true),
    retry: false,
  })
  return (
    <>
      <PageHeading
        eyebrow="STAGE CONTROL ROOM"
        title="운영 현황"
        description="현재 데이터베이스의 집계입니다. 개인 기록 내용은 조회하지 않습니다."
        action={
          <button
            className="button secondary small"
            disabled={overview.isFetching}
            onClick={() => void overview.refetch()}
          >
            새로고침
          </button>
        }
      />
      {overview.isPending ? (
        <Loading />
      ) : overview.isError ? (
        <ErrorState
          error={overview.error}
          retry={() => void overview.refetch()}
        />
      ) : (
        <div className="admin-stat-grid">
          {Object.entries(overview.data).map(([key, value]) => (
            <article key={key} className="panel">
              <strong>{value.toLocaleString()}</strong>
              <span>{labels[key as keyof Overview]}</span>
            </article>
          ))}
        </div>
      )}
      <div className="experience-shortcuts">
        <Link to="/admin/reports">신고 검토·콘텐츠 제재 →</Link>
        <Link to="/admin/artists">아티스트 등록·수정·삭제 →</Link>
        <Link to="/calendar">일정 등록·수정·삭제 →</Link>
      </div>
    </>
  )
}
