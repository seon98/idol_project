import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, json } from '../lib/api'
import { Modal, Spinner, ConfirmButton } from './ui'
import { useAuth } from '../lib/auth-context'
import { useToast } from './toast-context'

export function ReportButton({
  type,
  id,
}: {
  type: 'post' | 'comment'
  id: number
}) {
  const { authenticated } = useAuth()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('abuse')
  const [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  if (!authenticated) return null
  return (
    <>
      <button
        className="text-button safety-button"
        onClick={() => setOpen(true)}
      >
        신고
      </button>
      {open && (
        <Modal
          title="콘텐츠 신고"
          onClose={() => {
            if (!busy) setOpen(false)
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
                  '/reports',
                  json('POST', {
                    target_type: type,
                    target_id: id,
                    reason,
                    detail,
                  }),
                  true,
                )
                setOpen(false)
                toast('신고를 접수했습니다. 운영자가 검토합니다.')
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <label>
              신고 사유
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                <option value="abuse">욕설·괴롭힘</option>
                <option value="spam">스팸·도배</option>
                <option value="privacy">개인정보 노출</option>
                <option value="copyright">저작권</option>
                <option value="other">기타</option>
              </select>
            </label>
            <label>
              추가 설명
              <textarea
                value={detail}
                maxLength={2000}
                rows={3}
                onChange={(e) => setDetail(e.target.value)}
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy && <Spinner />}신고 접수
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}
export function BlockButton({ id }: { id: number }) {
  const cache = useQueryClient()
  return (
    <ConfirmButton
      label="사용자 차단"
      title="이 사용자를 차단할까요?"
      description="로그인한 상태에서 이 사용자의 글과 댓글이 숨겨집니다. 마이페이지에서 해제할 수 있습니다."
      onConfirm={async () => {
        await api(`/users/${id}/block`, json('PUT'), true)
        await Promise.all([
          cache.invalidateQueries({ queryKey: ['posts'] }),
          cache.invalidateQueries({ queryKey: ['post'] }),
          cache.invalidateQueries({ queryKey: ['comments'] }),
          cache.invalidateQueries({ queryKey: ['private-posts'] }),
          cache.invalidateQueries({ queryKey: ['blocks'] }),
        ])
      }}
    />
  )
}
