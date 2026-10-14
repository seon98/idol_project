import { useState } from 'react'
import {
  Bell,
  CheckCheck,
  MessageCircle,
  CalendarDays,
  Radio,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, json, query } from '../lib/api'
import { date } from '../lib/hooks'
import type { NotificationPage } from '../lib/types'
import {
  Empty,
  ErrorState,
  Loading,
  PageHeading,
  Pagination,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

export function Notifications() {
  const [page, setPage] = useState(1)
  const [unread, setUnread] = useState(false)
  const [busy, setBusy] = useState(false)
  const cache = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const items = useQuery({
    queryKey: ['notifications', page, unread],
    queryFn: () =>
      api<NotificationPage>(
        '/notifications' +
          query({
            limit: 20,
            offset: (page - 1) * 20,
            unread_only: unread ? 'true' : undefined,
          }),
        {},
        true,
      ),
    refetchInterval: 30000,
  })
  const update = () => cache.invalidateQueries({ queryKey: ['notifications'] })
  return (
    <>
      <PageHeading
        eyebrow="A LITTLE UPDATE FOR YOU"
        title="알림함"
        description="내 이야기에 찾아온 마음과 아티스트의 새 소식을 만나보세요."
        action={
          <button
            className="button secondary small"
            disabled={busy || !items.data?.unread_count}
            onClick={async () => {
              setBusy(true)
              try {
                await api('/notifications/read-all', json('PUT'), true)
                await update()
                toast('모든 알림을 읽음으로 표시했습니다.')
              } catch (e) {
                toast((e as Error).message, true)
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <Spinner /> : <CheckCheck size={16} />}모두 읽음
          </button>
        }
      />
      <div className="content-tabs">
        <button
          className={!unread ? 'selected' : ''}
          onClick={() => {
            setUnread(false)
            setPage(1)
          }}
        >
          전체 알림
        </button>
        <button
          className={unread ? 'selected' : ''}
          onClick={() => {
            setUnread(true)
            setPage(1)
          }}
        >
          읽지 않은 알림{' '}
          <span className="count-badge">{items.data?.unread_count || 0}</span>
        </button>
      </div>
      {items.isPending ? (
        <Loading />
      ) : items.isError ? (
        <ErrorState error={items.error} retry={() => void items.refetch()} />
      ) : (
        <>
          {items.data.items.length ? (
            <div className="notification-list">
              {items.data.items.map((item) => (
                <button
                  key={item.id}
                  className={`notification-item ${item.read_at ? '' : 'unread'}`}
                  onClick={async () => {
                    try {
                      await api(
                        `/notifications/${item.id}/read`,
                        json('PUT'),
                        true,
                      )
                      await update()
                      navigate(item.href)
                    } catch (e) {
                      toast((e as Error).message, true)
                    }
                  }}
                >
                  <span className="notification-icon">
                    {item.kind === 'comment' ? (
                      <MessageCircle size={20} />
                    ) : ['schedule', 'reminder'].includes(item.kind) ? (
                      <CalendarDays size={20} />
                    ) : (
                      <Radio size={20} />
                    )}
                  </span>
                  <span className="notification-copy">
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small>{date(item.created_at)}</small>
                  </span>
                  {!item.read_at && <span className="notification-dot" />}
                </button>
              ))}
            </div>
          ) : (
            <Empty
              title={
                unread ? '읽지 않은 알림이 없어요' : '아직 도착한 소식이 없어요'
              }
              description="내 글의 댓글과 팔로우한 아티스트의 새 이야기·일정이 이곳에 모여요."
              action={<Bell size={22} color="#c3b39f" />}
            />
          )}
          <Pagination
            total={items.data.total}
            page={page}
            limit={20}
            onChange={setPage}
          />
        </>
      )}
    </>
  )
}
