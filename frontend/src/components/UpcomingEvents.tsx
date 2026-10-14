import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ArrowRight } from 'lucide-react'
import { api, query } from '../lib/api'
import type { ArtistEvent, Page } from '../lib/types'
import { Empty, ErrorState, Loading } from './ui'
import { date } from '../lib/hooks'
import { eventKinds } from '../lib/features'
import type { EventKind } from '../lib/features'

export function UpcomingEvents({ artistId }: { artistId?: number }) {
  const [after] = useState(() => new Date().toISOString())
  const events = useQuery({
    queryKey: ['events', 'upcoming', artistId, after],
    queryFn: () =>
      api<Page<ArtistEvent>>(
        '/events' +
          query({ artist_id: artistId, starts_after: after, limit: 3 }),
      ),
  })
  return (
    <section className="content-section upcoming-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">NEXT ON STAGE</span>
          <h2>다가오는 무대와 소식</h2>
        </div>
        <Link
          className="subtle-link"
          to={artistId ? `/calendar?artist=${artistId}` : '/calendar'}
        >
          캘린더 <ArrowRight size={15} />
        </Link>
      </div>
      {events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <ErrorState error={events.error} retry={() => void events.refetch()} />
      ) : events.data.items.length ? (
        <div className="upcoming-list">
          {events.data.items.map((event) => {
            const month = new Intl.DateTimeFormat('sv-SE', {
              timeZone: 'Asia/Seoul',
              year: 'numeric',
              month: '2-digit',
            }).format(new Date(event.starts_at))
            return (
              <article key={event.id} className="upcoming-ticket">
                <CalendarDays size={23} />
                <div>
                  <span>
                    {eventKinds[event.kind as EventKind]} · {event.artist_name}
                  </span>
                  <h3>
                    <Link to={`/calendar?event=${event.id}&month=${month}`}>
                      {event.title}
                    </Link>
                  </h3>
                  <p>
                    {date(event.starts_at)} · {event.location || '장소 미정'}
                  </p>
                </div>
                {event.kind === 'concert' && (
                  <Link className="text-button" to={`/lounges/${event.id}`}>
                    팬 라운지 →
                  </Link>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <Empty
          title="다가오는 일정을 기다리고 있어요"
          description="새 공연과 컴백 일정이 등록되면 이곳에서 만날 수 있어요."
        />
      )}
    </section>
  )
}
