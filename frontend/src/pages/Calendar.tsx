import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarDays,
  ExternalLink,
  MapPin,
  Plus,
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { allItems, api, json, query } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { eventKinds } from '../lib/features'
import type { EventKind } from '../lib/features'
import type { Artist, ArtistEvent } from '../lib/types'
import {
  ConfirmButton,
  Empty,
  ErrorState,
  Loading,
  LoginPrompt,
  Modal,
  PageHeading,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

const today = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
})
function localDay(value: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}
function monthText(year: number, month: number) {
  return `${year}-${String(month).padStart(2, '0')}`
}
function range(month: string) {
  const [y, m] = month.split('-').map(Number)
  const next = m === 12 ? monthText(y + 1, 1) : monthText(y, m + 1)
  return {
    starts_after: new Date(`${month}-01T00:00:00+09:00`).toISOString(),
    starts_before: new Date(`${next}-01T00:00:00+09:00`).toISOString(),
  }
}
export function Calendar() {
  const [params, setParams] = useSearchParams()
  const given = params.get('month') || ''
  const month = /^(20\d{2})-(0[1-9]|1[0-2])$/.test(given)
    ? given
    : today.slice(0, 7)
  const [year, monthNum] = month.split('-').map(Number)
  const mode = params.get('mode') || 'all'
  const artistId = params.get('artist') || ''
  const [selected, setSelected] = useState('')
  const [form, setForm] = useState<ArtistEvent | 'new' | null>(null)
  const { user, authenticated } = useAuth()
  const eventId = Number(params.get('event'))
  const cache = useQueryClient()
  const toast = useToast()
  const artists = useQuery({
    queryKey: ['artists', 'select'],
    queryFn: () => allItems<Artist>('/artists'),
  })
  const privateView = mode !== 'all'
  const events = useQuery({
    queryKey: ['events', month, mode, artistId],
    queryFn: () =>
      allItems<ArtistEvent>(
        (privateView ? '/users/me/events' : '/events') +
          query({
            ...range(month),
            saved_only: mode === 'saved' ? 'true' : undefined,
            artist_id: !privateView && artistId ? artistId : undefined,
          }),
      ),
    enabled: !privateView || authenticated,
  })
  const saved = useQuery({
    queryKey: ['my-events'],
    queryFn: () => allItems<ArtistEvent>('/users/me/events?saved_only=true'),
    enabled: authenticated,
  })
  const detail = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => api<ArtistEvent>(`/events/${eventId}`),
    enabled: Number.isSafeInteger(eventId) && eventId > 0,
    retry: false,
  })
  const savedIds = new Set(saved.data?.map((e) => e.id))
  const change = (values: Record<string, string>) => {
    setSelected('')
    setParams({
      month,
      ...Object.fromEntries(params.entries()),
      ...values,
      event: '',
    })
  }
  const move = (direction: number) => {
    const value = new Date(Date.UTC(year, monthNum - 1 + direction, 1))
    change({
      month: monthText(value.getUTCFullYear(), value.getUTCMonth() + 1),
    })
  }
  const days = new Date(Date.UTC(year, monthNum, 0)).getUTCDate()
  const first = new Date(Date.UTC(year, monthNum - 1, 1)).getUTCDay()
  const list = (events.data || []).filter(
    (e) =>
      (!selected || localDay(e.starts_at) === selected) &&
      (!privateView || !artistId || e.artist_id === Number(artistId)),
  )
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ['events'] }),
      cache.invalidateQueries({ queryKey: ['event'] }),
      cache.invalidateQueries({ queryKey: ['my-events'] }),
      cache.invalidateQueries({ queryKey: ['notifications'] }),
    ])
  return (
    <>
      <PageHeading
        eyebrow="SAVE THE DATE"
        title="아티스트 캘린더"
        description="다가오는 무대와 설레는 날들을 한곳에 모았어요. 한국 시간 기준입니다."
        action={
          user?.role === 'ADMIN' && (
            <button
              className="button primary small"
              onClick={() => setForm('new')}
            >
              <Plus size={16} />
              일정 등록
            </button>
          )
        }
      />
      <div className="calendar-toolbar">
        <div className="calendar-month">
          <button
            className="icon-button"
            aria-label="이전 달"
            onClick={() => move(-1)}
          >
            <ArrowLeft size={18} />
          </button>
          <h2>
            {year}년 {monthNum}월
          </h2>
          <button
            className="icon-button"
            aria-label="다음 달"
            onClick={() => move(1)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
        <button
          className="button secondary small"
          onClick={() => change({ month: today.slice(0, 7) })}
        >
          이번 달
        </button>
      </div>
      <nav className="filter-chips" aria-label="일정 보기">
        <button
          className={mode === 'all' ? 'selected' : ''}
          onClick={() => change({ mode: 'all' })}
        >
          전체 일정
        </button>
        <button
          className={mode === 'following' ? 'selected' : ''}
          onClick={() => change({ mode: 'following' })}
        >
          팔로잉 아티스트
        </button>
        <button
          className={mode === 'saved' ? 'selected' : ''}
          onClick={() => change({ mode: 'saved' })}
        >
          관심 일정
        </button>
      </nav>
      <label className="calendar-filter">
        아티스트
        <select
          aria-label="일정 아티스트 필터"
          value={artistId}
          onChange={(e) => change({ artist: e.target.value })}
        >
          <option value="">전체 아티스트</option>
          {artists.data?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {privateView && !authenticated ? (
        <LoginPrompt message="로그인하면 팔로잉 아티스트와 저장한 관심 일정을 볼 수 있어요." />
      ) : events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <ErrorState error={events.error} retry={() => void events.refetch()} />
      ) : (
        <>
          <div
            className="calendar-grid"
            role="group"
            aria-label={`${year}년 ${monthNum}월 일정`}
          >
            <div className="calendar-weekdays">
              {'일월화수목금토'.split('').map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className="calendar-days">
              {Array.from({ length: first }, (_, i) => (
                <div key={`blank-${i}`} className="calendar-blank" />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const day = `${month}-${String(i + 1).padStart(2, '0')}`
                const items = (events.data || []).filter(
                  (e) =>
                    localDay(e.starts_at) === day &&
                    (!artistId || e.artist_id === Number(artistId)),
                )
                return (
                  <button
                    key={day}
                    aria-label={`${monthNum}월 ${i + 1}일, 일정 ${items.length}개`}
                    aria-pressed={selected === day}
                    className={`calendar-day ${selected === day ? 'selected' : ''} ${day === today ? 'today' : ''}`}
                    onClick={() => setSelected(selected === day ? '' : day)}
                  >
                    <span>{i + 1}</span>
                    <div>
                      {items.slice(0, 2).map((e) => (
                        <span
                          key={e.id}
                          className={`calendar-event-chip event-${e.kind}`}
                        >
                          {e.title}
                        </span>
                      ))}
                      {items.length > 2 && <small>+{items.length - 2}</small>}
                    </div>
                    {items.length > 0 && <i />}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="section-heading calendar-list-heading">
            <h2>
              {selected
                ? `${monthNum}월 ${Number(selected.slice(-2))}일`
                : '이번 달'}
              의 일정
            </h2>
            {selected && (
              <button className="text-button" onClick={() => setSelected('')}>
                날짜 선택 해제
              </button>
            )}
          </div>
          {list.length ? (
            <div className="event-list">
              {list.map((event) => (
                <EventRow
                  key={event.id}
                  event={event}
                  saved={savedIds.has(event.id)}
                  disabled={authenticated && (saved.isPending || saved.isError)}
                  onOpen={() =>
                    setParams({
                      ...Object.fromEntries(params.entries()),
                      month,
                      event: String(event.id),
                    })
                  }
                  refresh={refresh}
                />
              ))}
            </div>
          ) : (
            <Empty
              title="아직 등록된 일정이 없어요"
              description="관심 있는 아티스트의 컴백, 공연, 방송 소식을 기다려주세요."
            />
          )}
        </>
      )}
      {eventId > 0 && (
        <Modal
          title="일정 자세히 보기"
          onClose={() =>
            setParams({ ...Object.fromEntries(params.entries()), event: '' })
          }
        >
          {detail.isPending ? (
            <Loading />
          ) : detail.isError ? (
            <ErrorState error={detail.error} />
          ) : (
            <>
              <span className="category-tag">
                {eventKinds[detail.data.kind as EventKind]} ·{' '}
                {detail.data.artist_name}
              </span>
              <h3 className="event-detail-title">{detail.data.title}</h3>
              <p className="event-time">
                {timeFormat.format(new Date(detail.data.starts_at))}
                {detail.data.ends_at && (
                  <> ~ {timeFormat.format(new Date(detail.data.ends_at))}</>
                )}
              </p>
              {detail.data.location && (
                <p className="event-location">
                  <MapPin size={15} />
                  {detail.data.location}
                </p>
              )}
              <p className="event-description">{detail.data.description}</p>
              {detail.data.kind === 'concert' && (
                <Link
                  className="button primary small"
                  to={`/lounges/${detail.data.id}`}
                >
                  공연 팬 라운지 입장 →
                </Link>
              )}
              {detail.data.link_url && (
                <a
                  className="button secondary small"
                  href={detail.data.link_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  관련 페이지 <ExternalLink size={14} />
                </a>
              )}
              {user?.role === 'ADMIN' && (
                <div className="form-actions">
                  <button
                    className="button secondary small"
                    onClick={() => setForm(detail.data)}
                  >
                    일정 수정
                  </button>
                  <ConfirmButton
                    label="일정 삭제"
                    title="이 일정을 삭제할까요?"
                    description="이 일정과 연결된 관심 저장·알림이 함께 삭제됩니다."
                    onConfirm={async () => {
                      await api(`/events/${eventId}`, json('DELETE'), true)
                      await refresh()
                      setParams({
                        ...Object.fromEntries(params.entries()),
                        event: '',
                      })
                      toast('일정을 삭제했습니다.')
                    }}
                  />
                </div>
              )}
            </>
          )}
        </Modal>
      )}
      {form && (
        <EventForm
          event={form === 'new' ? undefined : form}
          artists={artists.data || []}
          initialArtist={artistId}
          month={month}
          onClose={() => setForm(null)}
          onSaved={async (event) => {
            await refresh()
            setForm(null)
            setParams({
              month: localDay(event.starts_at).slice(0, 7),
              event: String(event.id),
            })
          }}
        />
      )}
    </>
  )
}
function EventRow({
  event,
  saved,
  disabled,
  onOpen,
  refresh,
}: {
  event: ArtistEvent
  saved: boolean
  disabled: boolean
  onOpen: () => void
  refresh: () => Promise<unknown>
}) {
  const { authenticated } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <article className="event-row">
      <span className="event-date">
        <strong>{Number(localDay(event.starts_at).slice(-2))}</strong>
        <small>
          {new Intl.DateTimeFormat('ko-KR', {
            timeZone: 'Asia/Seoul',
            weekday: 'short',
          }).format(new Date(event.starts_at))}
        </small>
      </span>
      <button className="event-row-main" onClick={onOpen}>
        <span>
          {eventKinds[event.kind as EventKind]} · {event.artist_name}
        </span>
        <h3>{event.title}</h3>
        <p>
          <CalendarDays size={13} />
          {timeFormat.format(new Date(event.starts_at))}
          {event.location && <> · {event.location}</>}
        </p>
      </button>
      <button
        className={`icon-button event-save ${saved ? 'saved' : ''}`}
        aria-label={saved ? '관심 일정 취소' : '관심 일정 저장'}
        aria-pressed={saved}
        disabled={busy || disabled}
        onClick={async () => {
          if (!authenticated) {
            navigate('/login', { state: { from: '/calendar' } })
            return
          }
          setBusy(true)
          try {
            await api(
              `/events/${event.id}/save`,
              json(saved ? 'DELETE' : 'PUT'),
              true,
            )
            await refresh()
            toast(
              saved ? '관심 일정을 해제했습니다.' : '관심 일정에 저장했습니다.',
            )
          } catch (e) {
            toast((e as Error).message, true)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? (
          <Spinner />
        ) : (
          <Bookmark size={20} fill={saved ? 'currentColor' : 'none'} />
        )}
      </button>
    </article>
  )
}
function inputTime(value: string) {
  return `${localDay(value)}T${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))}`
}
function EventForm({
  event,
  artists,
  initialArtist,
  month,
  onClose,
  onSaved,
}: {
  event?: ArtistEvent
  artists: Artist[]
  initialArtist: string
  month: string
  onClose: () => void
  onSaved: (event: ArtistEvent) => Promise<void>
}) {
  const [artist, setArtist] = useState(
    String(event?.artist_id || initialArtist || artists[0]?.id || ''),
  )
  const [title, setTitle] = useState(event?.title || '')
  const [kind, setKind] = useState(event?.kind || 'comeback')
  const [start, setStart] = useState(
    event ? inputTime(event.starts_at) : `${month}-01T18:00`,
  )
  const [end, setEnd] = useState(event?.ends_at ? inputTime(event.ends_at) : '')
  const [description, setDescription] = useState(event?.description || '')
  const [location, setLocation] = useState(event?.location || '')
  const [url, setUrl] = useState(event?.link_url || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      title={event ? '일정 수정' : '새 일정 등록'}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          if (end && end < start) {
            setError('종료 시각은 시작 시각보다 빠를 수 없어요.')
            return
          }
          setBusy(true)
          try {
            const result = await api<ArtistEvent>(
              event ? `/events/${event.id}` : '/events',
              json(event ? 'PUT' : 'POST', {
                artist_id: Number(artist),
                title: title.trim(),
                kind,
                starts_at: new Date(start + '+09:00').toISOString(),
                ends_at: end ? new Date(end + '+09:00').toISOString() : null,
                description,
                location,
                link_url: url || null,
              }),
              true,
            )
            await onSaved(result)
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          아티스트
          <select
            required
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
          >
            <option value="">선택해주세요</option>
            {artists.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          일정 이름
          <input
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          일정 종류
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(eventKinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          시작 시각 (한국 시간)
          <input
            required
            type="datetime-local"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          종료 시각 (선택)
          <input
            type="datetime-local"
            min={start}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <label>
          장소
          <input
            maxLength={300}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </label>
        <label>
          소개
          <textarea
            rows={3}
            maxLength={10000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          관련 링크
          <input
            type="url"
            maxLength={2048}
            pattern="https?://.*"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            className="button secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            취소
          </button>
          <button
            className="button primary"
            disabled={busy || !artist || !title.trim()}
          >
            {busy && <Spinner />}일정 저장
          </button>
        </div>
      </form>
    </Modal>
  )
}
