import { Dashboard } from './pages/Dashboard'
import { AccountRecovery } from './pages/AccountRecovery'
import { Moderation } from './pages/Moderation'
import { AdminOverview } from './pages/AdminOverview'
import { Lounges, LoungeDetail } from './pages/Lounges'
import { Passport } from './pages/Passport'
import { Calendar } from './pages/Calendar'
import { Notifications } from './pages/Notifications'
import { useEffect } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Empty } from './components/ui'
import { Home } from './pages/Home'
import { AuthPage, RequireAdmin, RequireAuth } from './pages/Auth'
import {
  Artists,
  ArtistDetail,
  ArtistAdmin,
  ArtistAdminForm,
} from './pages/Artists'
import { Community } from './pages/Community'
import { PostDetail, PostEditor } from './pages/Posts'
import { Profile, PublicProfile } from './pages/Profile'

export default function App() {
  const location = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = 'STAGE — 우리의 취향이 만나는 곳'
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [location.pathname])
  return (
    <Routes>
      <Route
        path="/forgot-password"
        element={<AccountRecovery mode="request" />}
      />
      <Route
        path="/reset-password"
        element={<AccountRecovery mode="reset" />}
      />
      <Route path="/verify-email" element={<AccountRecovery mode="verify" />} />
      <Route path="/login" element={<AuthPage key="login" />} />
      <Route path="/signup" element={<AuthPage signup key="signup" />} />
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="artists" element={<Artists />} />
        <Route
          path="artists/:id"
          element={<ArtistDetail key={location.pathname} />}
        />
        <Route path="lounges" element={<Lounges />} />
        <Route
          path="lounges/:id"
          element={<LoungeDetail key={location.pathname} />}
        />
        <Route path="calendar" element={<Calendar />} />
        <Route path="community" element={<Community key="all" />} />
        <Route path="feed" element={<Community mode="feed" key="feed" />} />
        <Route path="likes" element={<Community mode="likes" key="likes" />} />
        <Route
          path="posts/:id"
          element={<PostDetail key={location.pathname} />}
        />
        <Route
          path="members/:id"
          element={<PublicProfile key={location.pathname} />}
        />
        <Route element={<RequireAuth />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="write" element={<PostEditor />} />
          <Route path="posts/:id/edit" element={<PostEditor />} />
          <Route path="passport" element={<Passport />} />
          <Route path="profile" element={<Profile />} />
          <Route path="notifications" element={<Notifications />} />
          <Route element={<RequireAdmin />}>
            <Route path="admin/reports" element={<Moderation />} />
            <Route path="admin" element={<AdminOverview />} />
            <Route path="admin/artists" element={<ArtistAdmin />} />
            <Route path="admin/artists/:id" element={<ArtistAdminForm />} />
          </Route>
        </Route>
        <Route
          path="*"
          element={
            <Empty
              title="이 무대는 찾을 수 없어요"
              description="주소를 확인하거나 홈으로 돌아가주세요."
              action={
                <Link className="button primary" to="/">
                  홈으로 돌아가기
                </Link>
              }
            />
          }
        />
      </Route>
    </Routes>
  )
}
