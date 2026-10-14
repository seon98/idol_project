import { useEffect, useState } from 'react'
import { ImagePlus, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { api, photoBlob } from '../lib/api'
import { mediaUrl } from '../lib/features'
import type { Photo } from '../lib/types'
import { Spinner } from './ui'

export function PhotoPicker({
  images,
  onChange,
  onBusy,
  disabled,
  maxImages = 6,
  visibility = 'public',
}: {
  images: Photo[]
  onChange: (images: Photo[]) => void
  onBusy: (busy: boolean) => void
  disabled: boolean
  maxImages?: number
  visibility?: 'public' | 'private'
}) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    const selected = Array.from(files)
    if (selected.length + images.length > maxImages) {
      setError(`사진은 최대 ${maxImages}장까지 첨부할 수 있어요.`)
      return
    }
    if (selected.some((f) => f.size > 8 * 1024 * 1024)) {
      setError('사진 한 장은 8MB 이하여야 합니다.')
      return
    }
    setUploading(true)
    onBusy(true)
    setError('')
    const next = [...images]
    try {
      for (const file of selected) {
        const form = new FormData()
        form.append('file', file)
        next.push(
          await api<Photo>(
            '/uploads?visibility=' + visibility,
            { method: 'POST', body: form },
            true,
          ),
        )
        onChange([...next])
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUploading(false)
      onBusy(false)
    }
  }
  const move = (i: number, direction: number) => {
    const next = [...images]
    ;[next[i], next[i + direction]] = [next[i + direction], next[i]]
    onChange(next)
  }
  return (
    <section className="photo-picker" aria-label="첨부 사진">
      <div className="photo-picker-heading">
        <strong>사진으로 순간을 나눠요</strong>
        <span>
          {images.length} / {maxImages}
        </span>
      </div>
      {images.length > 0 && (
        <div className="photo-previews">
          {images.map((image, i) => (
            <div key={image.id} className="photo-preview">
              <SecurePhoto photo={image} alt={`첨부 사진 ${i + 1}`} />
              <button
                type="button"
                className="photo-remove"
                aria-label={`사진 ${i + 1} 제거`}
                disabled={uploading || disabled}
                onClick={() =>
                  onChange(images.filter((p) => p.id !== image.id))
                }
              >
                <X size={15} />
              </button>
              <div className="photo-order">
                <button
                  type="button"
                  aria-label={`사진 ${i + 1} 앞으로 이동`}
                  disabled={i === 0 || uploading || disabled}
                  onClick={() => move(i, -1)}
                >
                  <ChevronLeft size={15} />
                </button>
                <span>{i + 1}</span>
                <button
                  type="button"
                  aria-label={`사진 ${i + 1} 뒤로 이동`}
                  disabled={i === images.length - 1 || uploading || disabled}
                  onClick={() => move(i, 1)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <label className="photo-upload-button">
        {uploading ? <Spinner /> : <ImagePlus size={19} />}
        <span>{uploading ? '사진을 올리고 있어요…' : '사진 첨부하기'}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          aria-label="사진 첨부"
          disabled={disabled || uploading || images.length >= maxImages}
          onChange={(e) => {
            void upload(e.target.files)
            e.target.value = ''
          }}
        />
      </label>
      <small>JPEG, PNG, WebP · 한 장당 8MB · 최대 {maxImages}장</small>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
export function PhotoGallery({
  images,
  compact = false,
}: {
  images: Photo[]
  compact?: boolean
}) {
  return images.length ? (
    <div className={`photo-gallery ${compact ? 'compact' : ''}`}>
      {images.slice(0, compact ? 3 : 6).map((photo, i) => (
        <a
          key={photo.id}
          href={mediaUrl(photo.url)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <img
            src={mediaUrl(photo.url)}
            alt={`게시글 사진 ${i + 1}`}
            loading="lazy"
          />
          {compact && i === 2 && images.length > 3 && (
            <span className="more-photos">+{images.length - 3}</span>
          )}
        </a>
      ))}
    </div>
  ) : null
}

export function SecurePhoto({ photo, alt }: { photo: Photo; alt: string }) {
  const [loaded, setLoaded] = useState({ source: '', url: '' })
  const url = loaded.source === photo.url ? loaded.url : ''
  const [failed, setFailed] = useState(false)
  const privatePhoto = photo.visibility === 'private'
  useEffect(() => {
    if (!privatePhoto) return
    let cancelled = false
    let objectUrl = ''
    photoBlob(photo.url)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (!cancelled) setLoaded({ source: photo.url, url: objectUrl })
        else URL.revokeObjectURL(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [privatePhoto, photo.url])
  if (privatePhoto && !url)
    return (
      <span className="private-photo-state" role="status">
        {failed ? '사진을 불러올 수 없습니다.' : '비공개 사진을 불러오는 중…'}
      </span>
    )
  return <img src={privatePhoto ? url : mediaUrl(photo.url)} alt={alt} />
}
