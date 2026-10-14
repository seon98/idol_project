import { ToastContext } from './toast-context'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Music2,
  RefreshCw,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'

interface Notice {
  id: number
  message: string
  error: boolean
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const notify = (message: string, error = false) => {
    const id = Date.now() + Math.random()
    setNotices((prev) => [...prev.slice(-2), { id, message, error }])
    timers.current.push(
      setTimeout(
        () => setNotices((prev) => prev.filter((n) => n.id !== id)),
        5000,
      ),
    )
  }
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {notices.map((n) => (
          <div key={n.id} className={`toast ${n.error ? 'toast-error' : ''}`}>
            <span>{n.error ? <X size={18} /> : <Check size={18} />}</span>
            {n.message}
            <button
              type="button"
              className="icon-button"
              aria-label="알림 닫기"
              onClick={() =>
                setNotices((prev) => prev.filter((item) => item.id !== n.id))
              }
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function Spinner() {
  return <LoaderCircle size={18} className="spin" aria-label="처리 중" />
}
export function Loading({
  text = '무대를 준비하고 있어요',
}: {
  text?: string
}) {
  return (
    <div className="loading-state" role="status">
      <span>{text}</span>
      <div className="loading-skeleton" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  )
}
export function ErrorState({
  error,
  retry,
}: {
  error: Error | null
  retry?: () => void
}) {
  return (
    <div className="error-state" role="alert">
      <p>{error?.message || '화면을 불러오지 못했습니다.'}</p>
      {retry && (
        <button type="button" className="button secondary" onClick={retry}>
          <RefreshCw size={16} /> 다시 시도
        </button>
      )}
    </div>
  )
}
export function Empty({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-art">
        <Music2 size={30} />
        <span>✦</span>
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>
          {title}
          <span className="orange-dot">.</span>
        </h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  )
}
export function Avatar({
  name,
  url,
  size = '',
}: {
  name: string
  url?: string | null
  size?: string
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  return (
    <span className={`avatar ${size}`}>
      {url && url !== failedUrl ? (
        <img
          src={url}
          alt=""
          onError={() => setFailedUrl(url || null)}
          referrerPolicy="no-referrer"
        />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="modal-heading">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="닫기"
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Pagination({
  total,
  page,
  limit,
  onChange,
}: {
  total: number
  page: number
  limit: number
  onChange: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages === 1) return null
  return (
    <nav className="pagination" aria-label="페이지 이동">
      <button
        type="button"
        className="button secondary small"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ArrowLeft size={16} /> 이전
      </button>
      <span>
        {page} / {pages}
      </span>
      <button
        type="button"
        className="button secondary small"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        다음 <ArrowRight size={16} />
      </button>
    </nav>
  )
}
export function LoginPrompt({
  message = '로그인하고 나만의 STAGE를 만들어보세요.',
}: {
  message?: string
}) {
  return (
    <Empty
      title="함께할 준비가 되셨나요?"
      description={message}
      action={
        <Link className="button primary" to="/login">
          로그인하기 <ArrowRight size={16} />
        </Link>
      }
    />
  )
}

export function ConfirmButton({
  label,
  title,
  description,
  onConfirm,
  danger = true,
}: {
  label: string
  title: string
  description: string
  onConfirm: () => Promise<void>
  danger?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <>
      <button
        type="button"
        className={`text-button ${danger ? 'danger-text' : ''}`}
        onClick={() => {
          setError('')
          setOpen(true)
        }}
      >
        {label}
      </button>
      {open && (
        <Modal
          title={title}
          onClose={() => {
            if (!busy) setOpen(false)
          }}
        >
          <p className="modal-description">{description}</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              취소
            </button>
            <button
              type="button"
              className={`button ${danger ? 'danger' : 'primary'}`}
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await onConfirm()
                  setOpen(false)
                } catch (e) {
                  setError((e as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy && <Spinner />}
              {label}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
