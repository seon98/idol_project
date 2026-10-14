import { UpcomingEvents } from '../components/UpcomingEvents'
import {
  ArrowRight,
  ArrowUpRight,
  Music2,
  Sparkles,
  Ticket,
  BookHeart,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import type { Artist, Page, Post } from '../lib/types'
import { ArtistCard, PostCard } from '../components/Cards'
import { Empty, ErrorState, Loading } from '../components/ui'

export function Home() {
  const { user } = useAuth()
  const artists = useQuery({
    queryKey: ['artists', 'home'],
    queryFn: () => api<Page<Artist>>('/artists?limit=4'),
  })
  const posts = useQuery({
    queryKey: ['posts', 'home'],
    queryFn: () => api<Page<Post>>('/posts?limit=4'),
  })
  return (
    <>
      <div className="home-intro">
        <div>
          <span className="eyebrow">WELCOME TO YOUR STAGE</span>
          <h1>
            {user ? `${user.nickname}님, 반가워요` : '우리의 취향이 만나는 곳'}
            <span className="orange-dot">.</span>
          </h1>
          <p>좋아하는 아티스트, 같은 마음의 팬들. 여기서 함께해요.</p>
        </div>
        <span className="intro-spark">✳</span>
      </div>
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-badge">
            <span /> FOR THE LOVE OF MUSIC
          </span>
          <h2>
            좋아하는 마음이
            <br />
            우리의 <span>무대</span>가 되는 곳.
          </h2>
          <p>
            조명이 켜지는 순간부터 마지막 앙코르까지.
            <br />
            당신의 이야기가 STAGE를 채워요.
          </p>
          <Link to="/artists" className="button dark">
            공연 라운지 입장 <ArrowUpRight size={18} />
          </Link>
        </div>
        <div className="hero-art concert-art" aria-hidden="true">
          <div className="concert-marquee">
            <span>YOUR FANDOM. YOUR STAGE.</span>
            <strong>
              THE NIGHT
              <br />
              IS OURS<span>✦</span>
            </strong>
            <small>PREPARE TO FEEL EVERYTHING</small>
          </div>
          <div className="sound-bars">
            {Array.from({ length: 18 }, (_, i) => (
              <span
                key={i}
                style={{
                  height: `${15 + ((i * 17) % 58)}px`,
                  animationDelay: `${i * 0.08}s`,
                }}
              />
            ))}
          </div>
          <div className="hero-floating">
            <Music2 size={15} /> 우리만의 앙코르는 계속돼요
          </div>
        </div>
      </section>
      <div className="experience-shortcuts home-experiences">
        <Link to="/lounges">
          <Ticket />
          <div>
            <strong>공연 팬 라운지</strong>
            <span>같은 무대를 기다리는 팬들과 함께</span>
          </div>
          <ArrowRight size={18} />
        </Link>
        <Link to="/passport">
          <BookHeart />
          <div>
            <strong>나의 공연 패스포트</strong>
            <span>그날의 노래와 추억을 티켓에 담아요</span>
          </div>
          <ArrowRight size={18} />
        </Link>
      </div>
      <UpcomingEvents />
      <div className="home-note">
        <Sparkles size={17} />
        <span>혼자 좋아해도 좋지만, 함께하면 더 특별하니까.</span>
        <Link to="/community">
          함께 이야기해요 <ArrowRight size={14} />
        </Link>
      </div>
      <section className="content-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FIND YOUR FAVORITE</span>
            <h2>
              내 마음의 아티스트 <span className="heading-star">✦</span>
            </h2>
          </div>
          <Link className="subtle-link" to="/artists">
            전체 보기 <ArrowRight size={15} />
          </Link>
        </div>
        {artists.isPending ? (
          <Loading />
        ) : artists.isError ? (
          <ErrorState
            error={artists.error}
            retry={() => void artists.refetch()}
          />
        ) : artists.data.items.length ? (
          <div className="artist-grid home-artists">
            {artists.data.items.map((artist) => (
              <ArtistCard artist={artist} key={artist.id} />
            ))}
          </div>
        ) : (
          <div className="empty-banner">
            <span className="empty-banner-symbol">✦</span>
            <div>
              <h3>새로운 무대를 준비 중이에요</h3>
              <p>아티스트가 등록되면 함께 응원할 수 있어요.</p>
            </div>
            {user?.role === 'ADMIN' ? (
              <Link to="/admin/artists" className="button secondary small">
                아티스트 등록 <ArrowRight size={15} />
              </Link>
            ) : (
              <Link to="/artists" className="subtle-link">
                둘러보기 <ArrowRight size={15} />
              </Link>
            )}
          </div>
        )}
      </section>
      <section className="content-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FROM THE COMMUNITY</span>
            <h2>지금, 우리가 나누는 이야기</h2>
          </div>
          <Link className="subtle-link" to="/community">
            더 보기 <ArrowRight size={15} />
          </Link>
        </div>
        {posts.isPending ? (
          <Loading />
        ) : posts.isError ? (
          <ErrorState error={posts.error} retry={() => void posts.refetch()} />
        ) : posts.data.items.length ? (
          <div className="post-list">
            {posts.data.items.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        ) : (
          <Empty
            title="첫 번째 이야기를 기다리고 있어요"
            description="오늘 마음에 남은 노래나 순간을 들려주세요."
            action={
              <Link to="/write" className="button secondary">
                첫 이야기 남기기 <ArrowRight size={16} />
              </Link>
            }
          />
        )}
      </section>
    </>
  )
}
