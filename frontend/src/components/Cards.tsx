import { categories } from '../lib/features'
import type { Category } from '../lib/features'
import { PhotoGallery } from './Photos'
import { useState } from 'react'
import { ArrowUpRight, Check, Heart, MessageCircle, Plus } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, json } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { date, useArtist, useAuthor, useFollows, useLikes } from '../lib/hooks'
import type { Artist, Post } from '../lib/types'
import { Avatar, Spinner } from './ui'
import { useToast } from './toast-context'

export function ArtistArtwork({
  artist,
  className = '',
}: {
  artist: Artist
  className?: string
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  return (
    <div className={`artist-artwork palette-${artist.id % 4} ${className}`}>
      {artist.image_url && artist.image_url !== failedUrl ? (
        <img
          src={artist.image_url}
          alt={`${artist.name} 아티스트 이미지`}
          onError={() => setFailedUrl(artist.image_url)}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <>
          <div className="art-orbit" />
          <span className="art-initial">
            {artist.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="art-star">✦</span>
          <span className="art-label">ON YOUR STAGE</span>
        </>
      )}
    </div>
  )
}
export function FollowButton({
  artist,
  compact = false,
}: {
  artist: Artist
  compact?: boolean
}) {
  const { authenticated } = useAuth()
  const follows = useFollows()
  const followed = follows.data?.some((item) => item.id === artist.id) || false
  const cache = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const mutation = useMutation({
    mutationFn: () =>
      api(
        `/artists/${artist.id}/follow`,
        json(followed ? 'DELETE' : 'PUT'),
        true,
      ),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['follows'] }),
        cache.invalidateQueries({ queryKey: ['artists'] }),
        cache.invalidateQueries({ queryKey: ['artist', artist.id] }),
        cache.invalidateQueries({ queryKey: ['private-posts'] }),
      ])
      toast(
        followed
          ? '팔로우를 취소했습니다.'
          : `${artist.name}의 무대에 함께하게 되었어요.`,
      )
    },
    onError: (error) => toast(error.message, true),
  })
  return (
    <button
      className={`button ${followed ? 'following' : 'secondary'} ${compact ? 'small' : ''}`}
      disabled={
        mutation.isPending ||
        (authenticated && follows.isPending) ||
        (authenticated && follows.isError)
      }
      onClick={() =>
        authenticated
          ? mutation.mutate()
          : navigate('/login', { state: { from: location.pathname } })
      }
    >
      {mutation.isPending ? (
        <Spinner />
      ) : followed ? (
        <Check size={16} />
      ) : (
        <Plus size={16} />
      )}
      {followed ? '팔로잉' : '팔로우'}
    </button>
  )
}
export function ArtistCard({ artist }: { artist: Artist }) {
  return (
    <article className="artist-card">
      <Link to={`/artists/${artist.id}`} className="artist-image-link">
        <ArtistArtwork artist={artist} />
        <span className="art-open">
          <ArrowUpRight size={19} />
        </span>
      </Link>
      <div className="artist-card-body">
        <Link to={`/artists/${artist.id}`}>
          <h3>{artist.name}</h3>
          <p>{artist.follower_count.toLocaleString()}명의 팬이 함께해요</p>
        </Link>
        <FollowButton artist={artist} compact />
      </div>
    </article>
  )
}
export function LikeButton({ post }: { post: Post }) {
  const { authenticated } = useAuth()
  const likes = useLikes()
  const liked = likes.data?.some((item) => item.id === post.id) || false
  const cache = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const mutation = useMutation({
    mutationFn: () =>
      api(`/posts/${post.id}/like`, json(liked ? 'DELETE' : 'PUT'), true),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['likes'] }),
        cache.invalidateQueries({ queryKey: ['posts'] }),
        cache.invalidateQueries({ queryKey: ['post', post.id] }),
        cache.invalidateQueries({ queryKey: ['private-posts'] }),
      ])
    },
    onError: (error) => toast(error.message, true),
  })
  return (
    <button
      className={`reaction ${liked ? 'is-liked' : ''}`}
      aria-label={liked ? '좋아요 취소' : '좋아요'}
      aria-pressed={liked}
      disabled={
        mutation.isPending ||
        (authenticated && likes.isPending) ||
        (authenticated && likes.isError)
      }
      onClick={() =>
        authenticated
          ? mutation.mutate()
          : navigate('/login', { state: { from: location.pathname } })
      }
    >
      {mutation.isPending ? (
        <Spinner />
      ) : (
        <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
      )}
      <span>{post.like_count}</span>
    </button>
  )
}
export function Author({ id, timestamp }: { id: number; timestamp?: string }) {
  const author = useAuthor(id)
  return (
    <div className="author-line">
      <Link to={`/members/${id}`} className="author-link">
        <Avatar
          name={author.data?.nickname || '팬'}
          url={author.data?.avatar_url}
        />
        <strong>
          {author.data?.nickname ||
            (author.isPending ? '불러오는 중' : '비활성 사용자')}
        </strong>
      </Link>
      {timestamp && <span>· {date(timestamp)}</span>}
    </div>
  )
}
export function PostCard({ post }: { post: Post }) {
  const artist = useArtist(post.artist_id)
  return (
    <article className="post-card">
      <div className="post-card-top">
        <Author id={post.author_id} timestamp={post.created_at} />
        <Link
          className="category-tag"
          to={post.artist_id ? `/artists/${post.artist_id}` : '/community'}
        >
          {artist.data?.name ||
            (post.artist_id ? '아티스트 이야기' : '자유 이야기')}
        </Link>
      </div>
      <Link to={`/posts/${post.id}`} className="post-content-link">
        <span className="category-label">
          {categories[post.category as Category] || categories.free}
        </span>
        <h3>{post.title}</h3>
        <p>{post.content}</p>
      </Link>
      <PhotoGallery images={post.images || []} compact />
      <div className="post-card-footer">
        <div className="reactions">
          <LikeButton post={post} />
          <Link
            className="reaction"
            to={`/posts/${post.id}#comments`}
            aria-label={`댓글 ${post.comment_count}개`}
          >
            <MessageCircle size={17} />
            <span>{post.comment_count}</span>
          </Link>
        </div>
        <Link className="read-link" to={`/posts/${post.id}`}>
          이야기 읽기 <ArrowUpRight size={14} />
        </Link>
      </div>
    </article>
  )
}
