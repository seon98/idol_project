import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookHeart, CalendarDays, Ticket, ArrowRight } from 'lucide-react'
import { api } from '../lib/api'
import type { ArtistEvent, Lounge, Page, PassportEntry } from '../lib/types'
import { Loading, ErrorState } from './ui'
import { date } from '../lib/hooks'

export function PersonalHub() {
  const events = useQuery({
    queryKey: ['my-events', 'profile'],
    queryFn: () =>
      api<Page<ArtistEvent>>(
        '/users/me/events?saved_only=true&limit=3',
        {},
        true,
      ),
  })
  const lounges = useQuery({
    queryKey: ['my-lounges', 'profile'],
    queryFn: () => api<Page<Lounge>>('/users/me/lounges?limit=3', {}, true),
  })
  const passport = useQuery({
    queryKey: ['passport', 'profile-count'],
    queryFn: () =>
      api<Page<PassportEntry>>('/users/me/passport?limit=1', {}, true),
  })
  return (
    <section className="personal-hub">
      <div className="experience-shortcuts">
        <Link to="/calendar?mode=saved">
          <CalendarDays />
          <div>
            <strong>관심 일정</strong>
            <span>{events.data?.total ?? '—'}개의 기대되는 순간</span>
          </div>
          <ArrowRight size={17} />
        </Link>
        <Link to="/passport">
          <BookHeart />
          <div>
            <strong>나의 공연 패스포트</strong>
            <span>{passport.data?.total ?? '—'}개의 공연 기록</span>
          </div>
          <ArrowRight size={17} />
        </Link>
      </div>
      <div className="hub-panels">
        <section className="panel hub-panel">
          <h3>
            <CalendarDays size={18} /> 저장한 일정
          </h3>
          {events.isPending ? (
            <Loading />
          ) : events.isError ? (
            <ErrorState
              error={events.error}
              retry={() => void events.refetch()}
            />
          ) : events.data.items.length ? (
            events.data.items.map((event) => (
              <Link
                className="hub-row"
                key={event.id}
                to={`/calendar?mode=saved&event=${event.id}&month=${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).format(new Date(event.starts_at))}`}
              >
                <strong>{event.title}</strong>
                <small>{date(event.starts_at)}</small>
              </Link>
            ))
          ) : (
            <p>캘린더에서 관심 일정을 저장해보세요.</p>
          )}
        </section>
        <section className="panel hub-panel">
          <h3>
            <Ticket size={18} /> 참여 중인 라운지
          </h3>
          {lounges.isPending ? (
            <Loading />
          ) : lounges.isError ? (
            <ErrorState
              error={lounges.error}
              retry={() => void lounges.refetch()}
            />
          ) : lounges.data.items.length ? (
            lounges.data.items.map((event) => (
              <Link
                className="hub-row"
                key={event.id}
                to={`/lounges/${event.id}`}
              >
                <strong>{event.title}</strong>
                <small>{event.artist_name}</small>
              </Link>
            ))
          ) : (
            <p>공연 라운지에서 같은 무대의 팬들을 만나보세요.</p>
          )}
          <Link className="text-button" to="/lounges">
            모든 공연 둘러보기 →
          </Link>
        </section>
      </div>
      {passport.isError && (
        <ErrorState
          error={passport.error}
          retry={() => void passport.refetch()}
        />
      )}
    </section>
  )
}
