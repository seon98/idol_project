export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}
export interface PublicUser {
  id: number
  nickname: string
  bio: string
  avatar_url: string
  created_at: string
}
export interface User extends PublicUser {
  email_verified: boolean
  email: string
  role: string
  is_active: boolean
}
export interface Tokens {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
}
export interface Artist {
  id: number
  name: string
  slug: string
  description: string
  image_url: string | null
  follower_count: number
  created_at: string
  updated_at: string
}
export interface Photo {
  visibility?: string
  id: string
  url: string
  width: number
  height: number
}
export interface Post {
  event_id: number | null
  category: string
  images: Photo[]
  id: number
  author_id: number
  artist_id: number | null
  title: string
  content: string
  like_count: number
  comment_count: number
  created_at: string
  updated_at: string
}
export interface Comment {
  id: number
  post_id: number
  author_id: number
  content: string
  created_at: string
  updated_at: string
}

export interface Notification {
  id: number
  kind: string
  title: string
  message: string
  href: string
  read_at: string | null
  created_at: string
}
export interface NotificationPage extends Page<Notification> {
  unread_count: number
}
export interface ArtistEvent {
  id: number
  artist_id: number
  artist_name: string
  title: string
  kind: string
  description: string
  location: string
  link_url: string
  starts_at: string
  ends_at: string | null
  is_saved: boolean
}

export interface Lounge extends ArtistEvent {
  member_count: number
  post_count: number
}
export interface PassportEntry {
  id: number
  event_id: number | null
  title: string
  artist_name: string
  location: string
  performed_at: string
  rating: number
  note: string
  favorite_song: string
  cover_id: string | null
  cover: Photo | null
}
