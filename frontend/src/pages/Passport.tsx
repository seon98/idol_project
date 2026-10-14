import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LockKeyhole, Plus, Star, Ticket, Music2 } from 'lucide-react'
import { allItems, api, json } from '../lib/api'
import { date } from '../lib/hooks'
import type { Lounge, PassportEntry, Photo } from '../lib/types'
import { PhotoPicker, SecurePhoto } from '../components/Photos'
import {
  ConfirmButton,
  Empty,
  ErrorState,
  Loading,
  Modal,
  PageHeading,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

export function Passport() {
  const [params, setParams] = useSearchParams()
  const [edit, setEdit] = useState<PassportEntry | 'new' | null>(
    params.get('event') ? 'new' : null,
  )
  const cache = useQueryClient()
  const items = useQuery({
    queryKey: ['passport'],
    queryFn: () => allItems<PassportEntry>('/users/me/passport'),
  })
  const refresh = () => cache.invalidateQueries({ queryKey: ['passport'] })
  const close = () => {
    setEdit(null)
    setParams({})
  }
  return (
    <>
      <PageHeading
        eyebrow="MY CONCERT PASSPORT"
        title="나의 공연 패스포트"
        description="티켓은 사라져도, 그날의 마음은 남으니까. 나만의 공연 기록을 모아보세요."
        action={
          <button
            className="button primary small"
            onClick={() => setEdit('new')}
          >
            <Plus size={16} />
            추억 기록하기
          </button>
        }
      />
      <div className="passport-stats">
        <div>
          <strong>{items.data?.length || 0}</strong>
          <span>기록한 무대</span>
        </div>
        <div>
          <strong>{new Set(items.data?.map((e) => e.artist_name)).size}</strong>
          <span>함께한 아티스트</span>
        </div>
        <div>
          <strong>
            {items.data?.length
              ? (
                  items.data.reduce((sum, e) => sum + e.rating, 0) /
                  items.data.length
                ).toFixed(1)
              : '—'}
          </strong>
          <span>평균 만족도</span>
        </div>
        <p>
          <LockKeyhole size={17} /> 이 패스포트는 나에게만 보여요.
        </p>
      </div>
      {items.isPending ? (
        <Loading />
      ) : items.isError ? (
        <ErrorState error={items.error} retry={() => void items.refetch()} />
      ) : items.data.length ? (
        <div className="passport-grid">
          {items.data.map((entry, index) => (
            <article className="passport-ticket" key={entry.id}>
              <div className="passport-cover">
                {entry.cover ? (
                  <SecurePhoto
                    photo={entry.cover}
                    alt={`${entry.title}의 추억 사진`}
                  />
                ) : (
                  <>
                    <Music2 size={55} />
                    <span>THE NIGHT WE REMEMBER</span>
                  </>
                )}
                <span className="passport-stamp">
                  STAGE
                  <br />#{String(items.data.length - index).padStart(3, '0')}
                </span>
              </div>
              <div className="passport-copy">
                <span className="eyebrow">{entry.artist_name}</span>
                <h2>{entry.title}</h2>
                <p className="ticket-date">
                  {date(entry.performed_at)} · {entry.location || '그날의 무대'}
                </p>
                <div
                  className="passport-stars"
                  aria-label={`평점 ${entry.rating}점`}
                >
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      size={16}
                      fill={i < entry.rating ? 'currentColor' : 'none'}
                    />
                  ))}
                </div>
                {entry.favorite_song && (
                  <p className="favorite-song">
                    <Music2 size={16} />
                    {entry.favorite_song}
                  </p>
                )}
                <p className="memory-note">
                  {entry.note || '그날의 한 줄 감상을 남겨보세요.'}
                </p>
                <div className="ticket-perforation" />
                <div className="passport-controls">
                  <button
                    className="text-button"
                    onClick={() => setEdit(entry)}
                  >
                    기록 수정
                  </button>
                  {entry.event_id && (
                    <Link
                      className="text-button"
                      to={`/lounges/${entry.event_id}`}
                    >
                      팬 라운지
                    </Link>
                  )}
                  <ConfirmButton
                    label="기록 삭제"
                    title="이 공연 기록을 삭제할까요?"
                    description="패스포트에서 기록이 삭제됩니다. 라운지의 글은 남습니다."
                    onConfirm={async () => {
                      await api(
                        `/users/me/passport/${entry.id}`,
                        json('DELETE'),
                        true,
                      )
                      await refresh()
                    }}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="첫 번째 공연 도장을 기다려요"
          description="공연 시작 이후에 사진, 기억에 남은 곡, 감상을 기록할 수 있어요."
          action={
            <Link className="button secondary" to="/lounges">
              공연 라운지 둘러보기 <Ticket size={16} />
            </Link>
          }
        />
      )}
      {edit && (
        <PassportForm
          entry={edit === 'new' ? undefined : edit}
          initialEvent={params.get('event') || ''}
          onClose={close}
          onSaved={async () => {
            await refresh()
            close()
          }}
        />
      )}
    </>
  )
}
function PassportForm({
  entry,
  initialEvent,
  onClose,
  onSaved,
}: {
  entry?: PassportEntry
  initialEvent: string
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [event, setEvent] = useState(String(entry?.event_id || initialEvent))
  const [rating, setRating] = useState(entry?.rating || 5)
  const [song, setSong] = useState(entry?.favorite_song || '')
  const [note, setNote] = useState(entry?.note || '')
  const [images, setImages] = useState<Photo[]>(
    entry?.cover ? [entry.cover] : [],
  )
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  const events = useQuery({
    queryKey: ['lounges', 'past', 'select'],
    queryFn: () => allItems<Lounge>('/lounges?period=past'),
    enabled: !entry,
  })
  return (
    <Modal
      title={entry ? '공연 기록 수정' : '공연 추억 기록'}
      onClose={() => {
        if (!busy && !uploading) onClose()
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
              entry ? `/users/me/passport/${entry.id}` : '/users/me/passport',
              json(entry ? 'PUT' : 'POST', {
                ...(!entry ? { event_id: Number(event) } : {}),
                rating,
                note,
                favorite_song: song,
                cover_id: images[0]?.id || null,
              }),
              true,
            )
            await onSaved()
            toast('공연의 추억을 패스포트에 담았습니다.')
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        {entry ? (
          <p className="form-hint">
            {entry.artist_name} · {entry.title}
          </p>
        ) : (
          <label>
            기록할 공연
            <select
              aria-label="기록할 공연"
              required
              value={event}
              onChange={(e) => setEvent(e.target.value)}
            >
              <option value="">공연을 선택해주세요</option>
              {events.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.artist_name} · {item.title}
                </option>
              ))}
            </select>
            <small>공연 시작 이후의 일정만 선택할 수 있습니다.</small>
          </label>
        )}
        {events.isError && !entry && (
          <ErrorState
            error={events.error}
            retry={() => void events.refetch()}
          />
        )}
        <label>
          그날의 만족도
          <select
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n}점 {'★'.repeat(n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          기억에 남는 곡
          <input
            value={song}
            maxLength={200}
            onChange={(e) => setSong(e.target.value)}
            placeholder="앙코르가 끝나도 맴도는 그 노래"
          />
        </label>
        <label>
          그날의 마음
          <textarea
            value={note}
            rows={4}
            maxLength={10000}
            onChange={(e) => setNote(e.target.value)}
            placeholder="조명이 켜졌을 때, 가장 기억에 남는 순간은?"
          />
        </label>
        {images.length ? (
          <div className="passport-photo-select">
            <SecurePhoto photo={images[0]} alt="패스포트 대표 사진" />
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => setImages([])}
            >
              대표 사진 해제
            </button>
          </div>
        ) : (
          <PhotoPicker
            maxImages={1}
            visibility="private"
            images={images}
            onChange={(p) => setImages(p.slice(0, 1))}
            onBusy={setUploading}
            disabled={busy}
          />
        )}
        <p className="form-hint">
          대표 사진 1장과 감상을 본인만 볼 수 있는 기록으로 보관합니다. 사진 URL
          자체는 공개입니다.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button secondary"
            disabled={busy || uploading}
            onClick={onClose}
          >
            취소
          </button>
          <button
            className="button primary"
            disabled={
              busy ||
              uploading ||
              (!entry && !events.data?.some((e) => String(e.id) === event))
            }
          >
            {busy && <Spinner />}패스포트 저장
          </button>
        </div>
      </form>
    </Modal>
  )
}
