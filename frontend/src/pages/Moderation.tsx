import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, json, query } from '../lib/api'
import type { Page } from '../lib/types'
import {
  Loading,
  ErrorState,
  Empty,
  PageHeading,
  Pagination,
  Modal,
  Spinner,
} from '../components/ui'

interface Report {
  id: number
  target_type: string
  target_id: number
  reason: string
  detail: string
  status: string
  preview: string
}
interface Audit {
  id: number
  action: string
  target_type: string
  target_id: number
  note: string
  created_at: string
}
export function Moderation() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('open')
  const [item, setItem] = useState<Report | null>(null)
  const [action, setAction] = useState('hide')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const reports = useQuery({
    queryKey: ['reports', page, status],
    queryFn: () =>
      api<Page<Report>>(
        '/admin/reports' +
          query({
            limit: 20,
            offset: (page - 1) * 20,
            status: status || undefined,
          }),
        {},
        true,
      ),
  })
  const audit = useQuery({
    queryKey: ['audit'],
    queryFn: () =>
      api<Page<Audit>>('/admin/moderation-audit?limit=10', {}, true),
  })
  return (
    <>
      <PageHeading
        eyebrow="KEEP THE STAGE SAFE"
        title="신고 관리"
        description="신고 내용을 검토하고 처리 사유를 기록합니다. 삭제는 되돌릴 수 없습니다."
      />
      <nav className="filter-chips">
        {[
          ['open', '검토 대기'],
          ['resolved', '처리 완료'],
          ['dismissed', '기각'],
          ['', '전체'],
        ].map(([key, label]) => (
          <button
            key={key}
            className={key === status ? 'selected' : ''}
            onClick={() => {
              setStatus(key)
              setPage(1)
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {reports.isPending ? (
        <Loading />
      ) : reports.isError ? (
        <ErrorState error={reports.error} />
      ) : (
        <>
          {reports.data.items.length ? (
            <div className="report-list">
              {reports.data.items.map((report) => (
                <article className="panel report-card" key={report.id}>
                  <span className="eyebrow">
                    #{report.id} · {report.target_type} #{report.target_id} ·{' '}
                    {report.reason}
                  </span>
                  <p className="report-preview">{report.preview}</p>
                  <p>{report.detail}</p>
                  <button
                    className="button secondary small"
                    onClick={() => {
                      setItem(report)
                      setNote('')
                      setError('')
                    }}
                  >
                    검토·처리
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="검토할 신고가 없어요"
              description="접수된 신고가 이곳에 표시됩니다."
            />
          )}
          <Pagination
            total={reports.data.total}
            page={page}
            limit={20}
            onChange={setPage}
          />
        </>
      )}
      <section className="content-section">
        <h2>최근 처리 기록</h2>
        {audit.isPending ? (
          <Loading />
        ) : audit.isError ? (
          <ErrorState error={audit.error} />
        ) : (
          audit.data.items.map((row) => (
            <div className="hub-row" key={row.id}>
              <strong>
                {row.action} · {row.target_type} #{row.target_id}
              </strong>
              <p>{row.note}</p>
              <small>{new Date(row.created_at).toLocaleString('ko-KR')}</small>
            </div>
          ))
        )}
      </section>
      {item && (
        <Modal
          title="신고 처리"
          onClose={() => {
            if (!busy) setItem(null)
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
                  `/admin/reports/${item.id}`,
                  json('PUT', { action, note }),
                  true,
                )
                await Promise.all([
                  cache.invalidateQueries({ queryKey: ['reports'] }),
                  cache.invalidateQueries({ queryKey: ['audit'] }),
                  cache.invalidateQueries({ queryKey: ['posts'] }),
                ])
                setItem(null)
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <label>
              처리 방법
              <select
                value={action}
                onChange={(e) => setAction(e.target.value)}
              >
                <option value="hide">콘텐츠 숨김</option>
                <option value="restore">콘텐츠 숨김 해제</option>
                <option value="dismiss">신고 기각</option>
                <option value="suspend">작성자 계정 제재</option>
                <option value="unsuspend">작성자 제재 해제</option>
                <option value="delete">콘텐츠 영구 삭제</option>
              </select>
            </label>
            <label>
              처리 사유
              <textarea
                required
                minLength={1}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {action === 'delete' && (
              <p className="form-error">
                콘텐츠를 영구 삭제합니다. 이 작업은 되돌릴 수 없습니다.
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy && <Spinner />}처리 확정
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}
