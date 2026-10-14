import { ReportButton, BlockButton } from '../components/Safety'
import { categories } from '../lib/features'
import type { Category } from '../lib/features'
import { PhotoGallery, PhotoPicker } from '../components/Photos'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  MessageCircle,
  PenLine,
  Send,
} from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { allItems, api, json, query } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useArtist } from '../lib/hooks'
import type { Artist, Comment, Page, Photo, Post } from '../lib/types'
import { Author, LikeButton } from '../components/Cards'
import {
  ConfirmButton,
  Empty,
  ErrorState,
  Loading,
  PageHeading,
  Pagination,
  Spinner,
} from '../components/ui'
import { useToast } from '../components/toast-context'

export function PostDetail() {
  const id = Number(useParams().id)
  const { user, authenticated } = useAuth()
  const post = useQuery({
    queryKey: ['post', id],
    queryFn: () => api<Post>(`/posts/${id}`),
    retry: false,
  })
  const artist = useArtist(post.data?.artist_id)
  const [page, setPage] = useState(1)
  const comments = useQuery({
    queryKey: ['comments', id, page],
    queryFn: () =>
      api<Page<Comment>>(
        `/posts/${id}/comments` + query({ limit: 20, offset: (page - 1) * 20 }),
      ),
    enabled: !!post.data,
  })
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cache = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const invalidate = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ['comments', id] }),
      cache.invalidateQueries({ queryKey: ['post', id] }),
      cache.invalidateQueries({ queryKey: ['posts'] }),
      cache.invalidateQueries({ queryKey: ['private-posts'] }),
      cache.invalidateQueries({ queryKey: ['likes'] }),
    ])
  if (post.isPending) return <Loading />
  if (post.isError)
    return <ErrorState error={post.error} retry={() => void post.refetch()} />
  const data = post.data
  const owner = user?.id === data.author_id || user?.role === 'ADMIN'
  return (
    <>
      <Link className="back-link" to="/community">
        <ArrowLeft size={16} /> 모든 이야기
      </Link>
      <article className="post-detail panel">
        <Link
          className="category-tag"
          to={data.artist_id ? `/artists/${data.artist_id}` : '/community'}
        >
          {artist.data?.name || '자유 이야기'}
        </Link>
        <h1>{data.title}</h1>
        <div className="post-detail-meta">
          <Author id={data.author_id} timestamp={data.created_at} />
          {owner && (
            <div className="inline-actions">
              <Link to={`/posts/${id}/edit`} className="text-button">
                <PenLine size={14} /> 수정
              </Link>
              <ConfirmButton
                label="삭제"
                title="이 이야기를 삭제할까요?"
                description="게시글과 모든 댓글·좋아요가 삭제됩니다. 이 작업은 되돌릴 수 없어요."
                onConfirm={async () => {
                  await api(`/posts/${id}`, json('DELETE'), true)
                  await invalidate()
                  toast('이야기를 삭제했습니다.')
                  navigate('/community')
                }}
              />
            </div>
          )}
        </div>
        {data.event_id && (
          <Link className="lounge-origin" to={`/lounges/${data.event_id}`}>
            이 공연의 팬 라운지로 돌아가기 →
          </Link>
        )}
        <span className="category-label">
          {categories[data.category as Category] || categories.free}
        </span>
        <div className="post-body">{data.content}</div>
        <PhotoGallery images={data.images || []} />
        {authenticated && data.author_id !== user?.id && (
          <div className="inline-actions">
            <ReportButton type="post" id={data.id} />
            <BlockButton id={data.author_id} />
          </div>
        )}
        <div className="post-detail-bottom">
          <LikeButton post={data} />
          <a className="reaction" href="#comments">
            <MessageCircle size={18} /> {data.comment_count}
          </a>
          <span>마음에 드는 이야기에 하트를 남겨주세요.</span>
        </div>
      </article>
      <section id="comments" className="comments-section">
        <div className="section-heading">
          <h2>
            함께 나누는 이야기{' '}
            <span className="count-badge">{data.comment_count}</span>
          </h2>
        </div>
        {authenticated ? (
          <form
            className="comment-composer"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!content.trim()) return
              setBusy(true)
              setError('')
              try {
                await api(
                  `/posts/${id}/comments`,
                  json('POST', { content: content.trim() }),
                  true,
                )
                setContent('')
                await invalidate()
                const total = (comments.data?.total || 0) + 1
                setPage(Math.ceil(total / 20))
                toast('댓글을 남겼습니다.')
              } catch (e) {
                setError((e as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <textarea
              aria-label="댓글 내용"
              required
              maxLength={2000}
              rows={3}
              placeholder="따뜻한 마음을 나눠주세요."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            <div>
              <span>{content.length} / 2,000</span>
              <button
                className="button primary small"
                disabled={busy || !content.trim()}
              >
                {busy ? <Spinner /> : <Send size={15} />}댓글 남기기
              </button>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </form>
        ) : (
          <div className="comment-login">
            <p>함께 이야기를 나누고 싶다면?</p>
            <Link to="/login" state={{ from: `/posts/${id}` }}>
              로그인하기 <ArrowRight size={14} />
            </Link>
          </div>
        )}
        {comments.isPending ? (
          <Loading text="댓글을 불러오고 있어요" />
        ) : comments.isError ? (
          <ErrorState
            error={comments.error}
            retry={() => void comments.refetch()}
          />
        ) : (
          <>
            {comments.data.items.length ? (
              <div className="comment-list">
                {comments.data.items.map((comment) => (
                  <CommentItem
                    key={comment.id}
                    comment={comment}
                    canEdit={
                      user?.id === comment.author_id || user?.role === 'ADMIN'
                    }
                    invalidate={invalidate}
                  />
                ))}
              </div>
            ) : (
              <p className="no-comments">첫 번째 댓글로 이야기를 이어주세요.</p>
            )}
            <Pagination
              page={page}
              total={comments.data.total}
              limit={20}
              onChange={setPage}
            />
          </>
        )}
      </section>
    </>
  )
}
function CommentItem({
  comment,
  canEdit,
  invalidate,
}: {
  comment: Comment
  canEdit: boolean
  invalidate: () => Promise<unknown>
}) {
  const [editing, setEditing] = useState(false)
  const [content, setContent] = useState(comment.content)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  return (
    <article className="comment-item">
      <div className="comment-heading">
        <Author id={comment.author_id} timestamp={comment.created_at} />
        {!canEdit && <ReportButton type="comment" id={comment.id} />}
        {canEdit && !editing && (
          <div className="inline-actions">
            <button
              className="text-button"
              onClick={() => {
                setContent(comment.content)
                setError('')
                setEditing(true)
              }}
            >
              수정
            </button>
            <ConfirmButton
              label="삭제"
              title="댓글을 삭제할까요?"
              description="삭제한 댓글은 되돌릴 수 없어요."
              onConfirm={async () => {
                await api(`/comments/${comment.id}`, json('DELETE'), true)
                await invalidate()
                toast('댓글을 삭제했습니다.')
              }}
            />
          </div>
        )}
      </div>
      {editing ? (
        <form
          className="form comment-edit"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError('')
            try {
              await api(
                `/comments/${comment.id}`,
                json('PATCH', { content: content.trim() }),
                true,
              )
              await invalidate()
              setEditing(false)
              toast('댓글을 수정했습니다.')
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <textarea
            aria-label="댓글 수정 내용"
            required
            rows={3}
            maxLength={2000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="button secondary small"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              취소
            </button>
            <button
              className="button primary small"
              disabled={busy || !content.trim()}
            >
              {busy && <Spinner />}저장
            </button>
          </div>
        </form>
      ) : (
        <p>{comment.content}</p>
      )}
    </article>
  )
}
export function PostEditor() {
  const { id } = useParams()
  const { user } = useAuth()
  const post = useQuery({
    queryKey: ['post', Number(id)],
    queryFn: () => api<Post>(`/posts/${id}`),
    enabled: !!id,
    retry: false,
  })
  if (id && post.isPending) return <Loading />
  if (id && post.isError) return <ErrorState error={post.error} />
  if (
    id &&
    post.data &&
    post.data.author_id !== user?.id &&
    user?.role !== 'ADMIN'
  )
    return (
      <Empty
        title="이 이야기를 수정할 권한이 없어요"
        description="직접 작성한 이야기만 수정할 수 있어요."
      />
    )
  return <EditorForm key={id || 'new'} post={post.data} />
}
function EditorForm({ post }: { post?: Post }) {
  const [params] = useSearchParams()
  const eventId = post?.event_id || Number(params.get('event')) || null
  const [artistId, setArtistId] = useState(
    String(post?.artist_id || params.get('artist') || ''),
  )
  const [category, setCategory] = useState<Category>(
    (post?.category as Category) || 'free',
  )
  const [images, setImages] = useState<Photo[]>(post?.images || [])
  const [uploading, setUploading] = useState(false)
  const [title, setTitle] = useState(post?.title || '')
  const [content, setContent] = useState(post?.content || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const artists = useQuery({
    queryKey: ['artists', 'select'],
    queryFn: () => allItems<Artist>('/artists'),
  })
  const cache = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  return (
    <>
      <Link
        className="back-link"
        to={post ? `/posts/${post.id}` : '/community'}
      >
        <ArrowLeft size={16} /> {post ? '이야기로 돌아가기' : '커뮤니티'}
      </Link>
      <PageHeading
        eyebrow="MAKE YOUR MOMENT"
        title={post ? '이야기 다듬기' : '당신의 이야기'}
        description="좋아하는 곡, 반짝이는 순간. 우리와 함께 나눠주세요."
      />
      {eventId && (
        <Link className="experience-banner" to={`/lounges/${eventId}`}>
          공연 라운지의 이야기 · 라운지로 돌아가기 →
        </Link>
      )}
      <form
        className="form panel editor-form"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            const data = {
              category,
              image_ids: images.map((p) => p.id),
              title: title.trim(),
              content: content.trim(),
              ...(!post
                ? {
                    artist_id: artistId ? Number(artistId) : null,
                    event_id: eventId,
                  }
                : {}),
            }
            const result = await api<Post>(
              post ? `/posts/${post.id}` : '/posts',
              json(post ? 'PATCH' : 'POST', data),
              true,
            )
            await Promise.all([
              cache.invalidateQueries({ queryKey: ['posts'] }),
              cache.invalidateQueries({ queryKey: ['post', result.id] }),
              cache.invalidateQueries({ queryKey: ['private-posts'] }),
              cache.invalidateQueries({ queryKey: ['likes'] }),
            ])
            toast(
              post
                ? '이야기를 수정했습니다.'
                : '새로운 이야기가 무대에 올랐어요.',
            )
            navigate(`/posts/${result.id}`)
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          어떤 무대의 이야기인가요?
          <select
            value={artistId}
            disabled={!!post || !!eventId}
            onChange={(e) => setArtistId(e.target.value)}
          >
            <option value="">자유 이야기</option>
            {artists.data?.map((artist) => (
              <option key={artist.id} value={artist.id}>
                {artist.name}
              </option>
            ))}
          </select>
          {artists.isError && (
            <span className="form-error">
              아티스트 목록을 불러오지 못했습니다.{' '}
              <button
                type="button"
                className="text-button"
                onClick={() => void artists.refetch()}
              >
                다시 시도
              </button>
            </span>
          )}
        </label>
        <label>
          게시글 분류
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
          >
            {Object.entries(categories).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          제목
          <input
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="이야기에 어울리는 제목을 지어주세요"
          />
        </label>
        <label>
          이야기
          <textarea
            className="editor-textarea"
            required
            maxLength={20000}
            rows={12}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="오늘 들은 노래, 오래 기억하고 싶은 무대… 무엇이든 좋아요."
          />
        </label>
        <PhotoPicker
          images={images}
          onChange={setImages}
          onBusy={setUploading}
          disabled={busy}
        />
        <div className="editor-note">
          <span>서로의 취향을 존중하는 이야기를 나눠주세요.</span>
          <span>{content.length.toLocaleString()} / 20,000</span>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <Link
            to={post ? `/posts/${post.id}` : '/community'}
            className="button secondary"
          >
            취소
          </Link>
          <button
            className="button primary"
            disabled={busy || uploading || !title.trim() || !content.trim()}
          >
            {busy ? <Spinner /> : <PenLine size={17} />}
            {post ? '수정 완료' : '이야기 올리기'}
          </button>
        </div>
      </form>
    </>
  )
}
