import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

async function login(
  page: Page,
  email = 'admin@example.com',
  password = 'Stage-test-123!',
) {
  await page.goto('/login')
  await page.getByLabel('이메일', { exact: true }).fill(email)
  await page.getByLabel('비밀번호', { exact: true }).fill(password)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await expect(page).not.toHaveURL(/\/login$/)
  await expect(
    page.getByRole('link', { name: '내 프로필', exact: true }).first(),
  ).toBeVisible()
}
async function seedArtist(request: APIRequestContext, suffix: string) {
  const response = await request.post('/api/v1/auth/login', {
    data: { email: 'admin@example.com', password: 'Stage-test-123!' },
  })
  expect(response.ok()).toBeTruthy()
  const tokens = await response.json()
  const artist = await request.post('/api/v1/artists', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    data: {
      name: `Artist ${suffix}`,
      slug: `artist-${suffix}`,
      description: '함께 만드는 새로운 무대.',
    },
  })
  expect(artist.status()).toBe(201)
  return artist.json()
}

test('home, empty states, mobile menu and protected routes', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: '우리의 취향이 만나는 곳.' }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: '첫 번째 이야기를 기다리고 있어요' }),
  ).toBeVisible()
  await page.screenshot({
    path: 'test-results/home-desktop.png',
    fullPage: true,
  })
  await page.goto('/write')
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '메뉴 열기' }).click()
  await page
    .getByRole('navigation', { name: '주 메뉴' })
    .getByRole('link', { name: '아티스트 탐색' })
    .click()
  await expect(page).toHaveURL(/\/artists$/)
  await expect(
    page.getByRole('heading', { name: '아티스트 탐색.' }),
  ).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  await page.goto('/')
  await page.screenshot({
    path: 'test-results/home-mobile.png',
    fullPage: true,
  })
})

test('admin can create, edit and delete artists through the UI', async ({
  page,
}) => {
  await login(page)
  await page.goto('/admin/artists/new')
  await page.getByLabel('아티스트 이름').fill('UI Test Artist')
  await page.getByLabel('고유 주소 (slug)').fill('ui-test-artist')
  await page
    .getByLabel('소개', { exact: true })
    .fill('새로운 아티스트를 소개합니다.')
  await page.getByRole('button', { name: '저장하기' }).click()
  await expect(
    page.getByRole('heading', { name: 'UI Test Artist.' }),
  ).toBeVisible()
  await page.getByRole('link', { name: '정보 수정' }).click()
  await page.getByLabel('아티스트 이름').fill('Updated UI Artist')
  await page.getByRole('button', { name: '저장하기' }).click()
  await expect(
    page.getByRole('heading', { name: 'Updated UI Artist.' }),
  ).toBeVisible()
  await page.getByRole('link', { name: '정보 수정' }).click()
  await page.getByRole('button', { name: '아티스트 삭제', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '아티스트 삭제', exact: true })
    .click()
  await expect(page).toHaveURL(/\/admin\/artists$/)
  await expect(
    page.getByText('Updated UI Artist', { exact: true }),
  ).toHaveCount(0)
})

test('member journey: signup, follow, post, like, comments, profile and password', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const email = `fan-${suffix}@example.com`
  const artist = await seedArtist(request, suffix)
  await page.goto('/signup')
  await page.getByLabel('닉네임', { exact: true }).fill(`팬 ${suffix}`)
  await page.getByLabel('이메일', { exact: true }).fill(email)
  await page.getByLabel('비밀번호', { exact: true }).fill('Stage-test-123!')
  await page.getByRole('button', { name: '가입하고 시작하기' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/admin/artists')
  await expect(
    page.getByRole('heading', { name: '관리자만 이용할 수 있는 페이지예요.' }),
  ).toBeVisible()
  await page.goto(`/artists/${artist.id}`)
  await page.getByRole('button', { name: '팔로우', exact: true }).click()
  await expect(page.getByRole('button', { name: '팔로잉' })).toBeVisible()
  await page
    .getByRole('main')
    .getByRole('link', { name: '이야기 쓰기' })
    .first()
    .click()
  await page.getByLabel('제목', { exact: true }).fill('나의 첫 STAGE 이야기')
  await page
    .getByLabel('이야기', { exact: true })
    .fill('함께 나누는 음악과 마음. <script>안전하게 텍스트로 표시</script>')
  await page.getByRole('button', { name: '이야기 올리기' }).click()
  await expect(
    page.getByRole('heading', { name: '나의 첫 STAGE 이야기', exact: true }),
  ).toBeVisible()
  const postUrl = page.url()
  await page.getByRole('button', { name: '좋아요', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '좋아요 취소', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('댓글 내용').fill('응원합니다!')
  await page.getByRole('button', { name: '댓글 남기기' }).click()
  await expect(page.getByText('응원합니다!', { exact: true })).toBeVisible()
  await page
    .locator('.comment-item')
    .getByRole('button', { name: '수정', exact: true })
    .click()
  await page.getByLabel('댓글 수정 내용').fill('댓글을 수정했습니다.')
  await page
    .locator('.comment-edit')
    .getByRole('button', { name: '저장', exact: true })
    .click()
  await expect(
    page.getByText('댓글을 수정했습니다.', { exact: true }).first(),
  ).toBeVisible()
  await page
    .locator('.comment-item')
    .getByRole('button', { name: '삭제', exact: true })
    .click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '삭제', exact: true })
    .click()
  await expect(page.locator('.comment-item')).toHaveCount(0)
  await page.getByRole('link', { name: '수정', exact: true }).click()
  await page.getByLabel('제목', { exact: true }).fill('다듬은 STAGE 이야기')
  await page.getByRole('button', { name: '수정 완료' }).click()
  await expect(
    page.getByRole('heading', { name: '다듬은 STAGE 이야기' }),
  ).toBeVisible()
  await page.goto('/feed')
  await expect(
    page.getByRole('heading', { name: '다듬은 STAGE 이야기' }),
  ).toBeVisible()
  await page.goto('/likes')
  await expect(
    page.getByRole('heading', { name: '다듬은 STAGE 이야기' }),
  ).toBeVisible()
  await page.goto('/community?search=다듬은')
  await expect(
    page.getByRole('heading', { name: '다듬은 STAGE 이야기' }),
  ).toBeVisible()
  await page.goto('/profile')
  await page.getByRole('button', { name: '프로필 편집' }).click()
  await page.getByLabel('닉네임', { exact: true }).fill(`수정한 팬 ${suffix}`)
  await page.getByLabel('소개', { exact: true }).fill('좋아하는 음악을 나눠요.')
  await page.getByRole('button', { name: '저장하기', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: `수정한 팬 ${suffix}`, exact: true }),
  ).toBeVisible()
  await page.goto(postUrl)
  await page.getByRole('button', { name: '삭제', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '삭제', exact: true })
    .click()
  await expect(page).toHaveURL(/\/community$/)
  await page.goto('/profile')
  await page.getByRole('button', { name: '비밀번호 변경', exact: true }).click()
  await page.getByLabel('현재 비밀번호').fill('Stage-test-123!')
  await page
    .getByLabel('새 비밀번호', { exact: true })
    .fill('New-stage-password-123!')
  await page.getByLabel('새 비밀번호 확인').fill('New-stage-password-123!')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '비밀번호 변경', exact: true })
    .click()
  await expect(page).toHaveURL(/\/login$/)
  await login(page, email, 'New-stage-password-123!')
  await page.goto('/profile')
  await page.getByRole('button', { name: '계정 비활성화', exact: true }).click()
  await page.getByLabel('현재 비밀번호').fill('New-stage-password-123!')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '계정 비활성화', exact: true })
    .click()
  await expect(page).toHaveURL(/\/login$/)
})

test('access token refresh and revoked session redirect', async ({
  page,
  request,
}) => {
  const loginResponse = await request.post('/api/v1/auth/login', {
    data: { email: 'admin@example.com', password: 'Stage-test-123!' },
  })
  const tokens = await loginResponse.json()
  await page.addInitScript(
    (value) => sessionStorage.setItem('stage.session', JSON.stringify(value)),
    tokens,
  )
  let refreshes = 0
  let first = true
  page.on('request', (req) => {
    if (req.url().endsWith('/auth/refresh')) refreshes++
  })
  await page.route('**/api/v1/users/me', async (route) => {
    if (route.request().method() === 'GET' && first) {
      first = false
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'expired' }),
      })
    } else await route.continue()
  })
  await page.goto('/profile')
  await expect(
    page.getByRole('heading', { name: 'STAGE 관리자', exact: true }),
  ).toBeVisible()
  expect(refreshes).toBe(1)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'STAGE 관리자', exact: true }),
  ).toBeVisible()
  await request.post('/api/v1/auth/logout', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  // Reload uses the rotated session; server-side logout revoked it immediately.
  await page.reload()
  await expect(page).toHaveURL(/\/login$/)
})

test('API connection failures display retry UI', async ({ page }) => {
  await page.route('**/api/v1/posts?*', (route) => route.abort('failed'))
  await page.goto('/community')
  await expect(
    page.getByRole('alert').filter({ hasText: '서버에 연결할 수 없습니다.' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
})

test('community search and pagination use actual paginated API data', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const loginResponse = await request.post('/api/v1/auth/login', {
    data: { email: 'admin@example.com', password: 'Stage-test-123!' },
  })
  const tokens = await loginResponse.json()
  for (let i = 0; i < 11; i++) {
    const response = await request.post('/api/v1/posts', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      data: { title: `Pagination ${suffix} ${i}`, content: 'Page test story' },
    })
    expect(response.status()).toBe(201)
  }
  await page.goto('/community')
  await page.getByLabel('게시글 제목 검색').fill(`Pagination ${suffix}`)
  await page.getByRole('button', { name: '검색', exact: true }).click()
  await expect(page.locator('.post-card')).toHaveCount(10)
  await page.getByRole('button', { name: '다음' }).click()
  await expect(page.locator('.post-card')).toHaveCount(1)
  await expect(page).toHaveURL(/page=2/)
  await page.getByRole('button', { name: '이전' }).click()
  await expect(page.locator('.post-card')).toHaveCount(10)
})

test('invalid artist addresses display a recoverable empty state', async ({
  page,
}) => {
  await page.goto('/artists/not-an-id')
  await expect(
    page.getByRole('heading', { name: '아티스트를 찾을 수 없어요' }),
  ).toBeVisible()
})

test('photo upload, category filtering and image removal', async ({ page }) => {
  await login(page)
  await page.goto('/write')
  await page.getByLabel('제목', { exact: true }).fill('사진과 함께한 공연 후기')
  await page
    .getByLabel('이야기', { exact: true })
    .fill('무대의 순간을 기록합니다.')
  await page.getByLabel('게시글 분류').selectOption('review')
  await page.getByLabel('사진 첨부').setInputFiles({
    name: 'stage.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await expect(page.getByRole('button', { name: '사진 1 제거' })).toBeVisible()
  await page.getByRole('button', { name: '이야기 올리기' }).click()
  await expect(page.locator('.photo-gallery img')).toHaveCount(1)
  const url = page.url()
  expect(
    await page
      .locator('.photo-gallery img')
      .evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
  ).toBe(true)
  await page.goto('/community?category=review')
  await expect(
    page.getByRole('heading', { name: '사진과 함께한 공연 후기' }),
  ).toBeVisible()
  await page.goto('/community?category=fanart')
  await expect(
    page.getByRole('heading', { name: '사진과 함께한 공연 후기' }),
  ).toHaveCount(0)
  await page.goto(url)
  await page.getByRole('link', { name: '수정', exact: true }).click()
  await page.getByRole('button', { name: '사진 1 제거' }).click()
  await page.getByRole('button', { name: '수정 완료' }).click()
  await expect(page.locator('.photo-gallery img')).toHaveCount(0)
})

test('calendar management, bookmarks and follower notifications', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const artist = await seedArtist(request, suffix)
  await login(page)
  const tokens = await (
    await request.post('/api/v1/auth/login', {
      data: { email: 'admin@example.com', password: 'Stage-test-123!' },
    })
  ).json()
  await request.put(`/api/v1/artists/${artist.id}/follow`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  await page.goto('/calendar?month=2026-10')
  await page.getByRole('button', { name: '일정 등록', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('combobox', { name: '아티스트', exact: true })
    .selectOption(String(artist.id))
  await page.getByLabel('일정 이름').fill(`가을 공연 ${suffix}`)
  await page.getByLabel('일정 종류').selectOption('concert')
  await page.getByLabel('시작 시각 (한국 시간)').fill('2026-10-25T19:00')
  await page.getByRole('button', { name: '일정 저장', exact: true }).click()
  await expect(
    page.getByRole('dialog', { name: '일정 자세히 보기' }),
  ).toBeVisible()
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await expect(
    page.getByRole('button', { name: new RegExp(`가을 공연 ${suffix}`) }),
  ).toBeVisible()
  await page.getByRole('button', { name: '관심 일정 저장' }).click()
  await page.getByRole('button', { name: '관심 일정', exact: true }).click()
  await expect(page.locator('.event-row')).toHaveCount(1)
  await page.screenshot({
    path: 'test-results/calendar-desktop.png',
    fullPage: true,
  })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/calendar-mobile.png',
    fullPage: true,
  })
  // Another member posts to the followed artist; the admin receives an unread notification.
  const email = `notice-${suffix}@example.com`
  await request.post('/api/v1/auth/signup', {
    data: { email, nickname: '알림 테스트 팬', password: 'Stage-test-123!' },
  })
  const fan = await (
    await request.post('/api/v1/auth/login', {
      data: { email, password: 'Stage-test-123!' },
    })
  ).json()
  const post = await request.post('/api/v1/posts', {
    headers: { Authorization: `Bearer ${fan.access_token}` },
    data: {
      title: `새 소식 ${suffix}`,
      content: '같이 이야기해요',
      artist_id: artist.id,
    },
  })
  expect(post.status()).toBe(201)
  await page.goto('/notifications')
  await expect(
    page
      .locator('.notification-item.unread')
      .filter({ hasText: `새 소식 ${suffix}` }),
  ).toBeVisible()
  await page.getByRole('button', { name: '모두 읽음' }).click()
  await expect(page.locator('.notification-item.unread')).toHaveCount(0)
  await page
    .locator('.notification-item')
    .filter({ hasText: `새 소식 ${suffix}` })
    .click()
  await expect(
    page.getByRole('heading', { name: `새 소식 ${suffix}` }),
  ).toBeVisible()
  await page.goto('/calendar?month=2026-10')
  await page
    .getByRole('button', { name: new RegExp(`가을 공연 ${suffix}`) })
    .click()
  await page.getByRole('button', { name: '일정 수정', exact: true }).click()
  await page.getByLabel('일정 이름').fill(`수정한 공연 ${suffix}`)
  await page.getByRole('button', { name: '일정 저장', exact: true }).click()
  await expect(
    page
      .getByRole('dialog')
      .getByRole('heading', { name: `수정한 공연 ${suffix}` }),
  ).toBeVisible()
  await page.getByRole('button', { name: '일정 삭제', exact: true }).click()
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: '일정 삭제', exact: true })
    .click()
  await expect(page.locator('.event-row')).toHaveCount(0)
})

test('concert lounge participation, connected stories and private passport', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const artist = await seedArtist(request, `encore-${suffix}`)
  const admin = await (
    await request.post('/api/v1/auth/login', {
      data: { email: 'admin@example.com', password: 'Stage-test-123!' },
    })
  ).json()
  const eventResponse = await request.post('/api/v1/events', {
    headers: { Authorization: `Bearer ${admin.access_token}` },
    data: {
      artist_id: artist.id,
      title: `Encore ${suffix}`,
      kind: 'concert',
      location: 'STAGE Hall',
      starts_at: '2026-09-20T19:00:00+09:00',
    },
  })
  expect(eventResponse.status()).toBe(201)
  const event = await eventResponse.json()
  const email = `encore-${suffix}@example.com`
  await request.post('/api/v1/auth/signup', {
    data: {
      email,
      nickname: `앙코르 팬 ${suffix}`,
      password: 'Stage-test-123!',
    },
  })
  await login(page, email)
  await page.goto('/lounges')
  await page.getByRole('button', { name: '지난 공연', exact: true }).click()
  await page
    .getByRole('link')
    .filter({ hasText: `Encore ${suffix}` })
    .click()
  await page.getByRole('button', { name: '라운지 참여', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '라운지 나가기' }),
  ).toBeVisible()
  await page.getByRole('link', { name: '라운지 글쓰기' }).click()
  await page.getByLabel('제목', { exact: true }).fill(`Encore 후기 ${suffix}`)
  await page
    .getByLabel('이야기', { exact: true })
    .fill('함께 불렀던 앙코르가 기억나요.')
  await page.getByLabel('게시글 분류').selectOption('review')
  await page.getByRole('button', { name: '이야기 올리기' }).click()
  await page
    .getByRole('link', { name: '이 공연의 팬 라운지로 돌아가기' })
    .click()
  await page.getByRole('button', { name: '공연 후기', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: `Encore 후기 ${suffix}` }),
  ).toBeVisible()
  await page.screenshot({
    path: 'test-results/lounge-desktop.png',
    fullPage: true,
  })
  await page.getByRole('link', { name: '공연을 내 패스포트에' }).click()
  await expect(
    page.getByRole('dialog', { name: '공연 추억 기록' }),
  ).toBeVisible()
  await page.getByLabel('기억에 남는 곡').fill('Our Encore')
  await page.getByLabel('그날의 마음').fill('첫 응원봉, 마지막 앙코르.')
  await page.getByLabel('사진 첨부').setInputFiles({
    name: 'memory.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await expect(page.getByAltText('패스포트 대표 사진')).toBeVisible()
  await page.getByRole('button', { name: '패스포트 저장', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.passport-ticket')).toHaveCount(1)
  await expect(
    page.getByText('첫 응원봉, 마지막 앙코르.', { exact: true }),
  ).toBeVisible()
  const otherRecords = await request.get('/api/v1/users/me/passport', {
    headers: { Authorization: `Bearer ${admin.access_token}` },
  })
  expect((await otherRecords.json()).total).toBe(0)
  await page.getByRole('button', { name: '기록 수정', exact: true }).click()
  await page.getByLabel('그날의 마음').fill('다시 만나고 싶은 무대.')
  await page.getByRole('button', { name: '패스포트 저장', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByText('다시 만나고 싶은 무대.', { exact: true }),
  ).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/passport-mobile.png',
    fullPage: true,
  })
  await page.getByRole('button', { name: '기록 삭제', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '기록 삭제', exact: true })
    .click()
  await expect(page.locator('.passport-ticket')).toHaveCount(0)
  await page.goto(`/lounges/${event.id}`)
  await page.getByRole('button', { name: '라운지 나가기' }).click()
  await expect(
    page.getByRole('button', { name: '라운지 참여', exact: true }),
  ).toBeVisible()
})

test('discovery filters, upcoming events, personal hub and admin overview', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const artist = await seedArtist(request, `discovery-${suffix}`)
  const admin = await (
    await request.post('/api/v1/auth/login', {
      data: { email: 'admin@example.com', password: 'Stage-test-123!' },
    })
  ).json()
  const headers = { Authorization: `Bearer ${admin.access_token}` }
  const future = new Date(Date.now() + 86400000 * 14).toISOString()
  const event = await (
    await request.post('/api/v1/events', {
      headers,
      data: {
        artist_id: artist.id,
        title: `Next stage ${suffix}`,
        kind: 'concert',
        starts_at: future,
      },
    })
  ).json()
  await request.post('/api/v1/posts', {
    headers,
    data: {
      title: `Discover ${suffix}`,
      content: 'Discover actual artist data',
      artist_id: artist.id,
      category: 'info',
    },
  })
  await login(page)
  await page.goto('/')
  await expect(
    page.getByRole('link', { name: `Next stage ${suffix}` }),
  ).toBeVisible()
  await page.goto('/community')
  await page.getByLabel('게시글 아티스트 필터').selectOption(String(artist.id))
  await page.getByRole('button', { name: '정보', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`artist=${artist.id}`))
  await expect(page.locator('.post-card')).toHaveCount(1)
  await expect(
    page.getByRole('heading', { name: `Discover ${suffix}` }),
  ).toBeVisible()
  await request.put(`/api/v1/events/${event.id}/save`, { headers })
  await request.put(`/api/v1/lounges/${event.id}/join`, { headers })
  await page.goto('/profile')
  await expect(
    page
      .locator('.hub-panels')
      .getByText(`Next stage ${suffix}`, { exact: true }),
  ).toHaveCount(2)
  await page
    .getByRole('link', { name: /나의 공연 패스포트/ })
    .last()
    .click()
  await expect(page).toHaveURL(/\/passport$/)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: '운영 현황.' })).toBeVisible()
  await expect(page.locator('.admin-stat-grid article')).toHaveCount(7)
  await page.screenshot({
    path: 'test-results/admin-overview-desktop.png',
    fullPage: true,
  })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/admin-overview-mobile.png',
    fullPage: true,
  })
  await page.goto('/profile')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/profile-hub-mobile.png',
    fullPage: true,
  })
})

test('reporting, admin review and user block management', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const writerEmail = `safety-writer-${suffix}@example.com`
  const fanEmail = `safety-fan-${suffix}@example.com`
  for (const [email, nickname] of [
    [writerEmail, `작성자 ${suffix}`],
    [fanEmail, `신고자 ${suffix}`],
  ])
    await request.post('/api/v1/auth/signup', {
      data: { email, nickname, password: 'Stage-test-123!' },
    })
  const writer = await (
    await request.post('/api/v1/auth/login', {
      data: { email: writerEmail, password: 'Stage-test-123!' },
    })
  ).json()
  const post = await (
    await request.post('/api/v1/posts', {
      headers: { Authorization: `Bearer ${writer.access_token}` },
      data: { title: `Safety ${suffix}`, content: '신고 검토 대상' },
    })
  ).json()
  await login(page, fanEmail)
  await page.goto(`/posts/${post.id}`)
  await page.getByRole('button', { name: '신고', exact: true }).click()
  await page.getByLabel('추가 설명').fill('검토해주세요.')
  await page.getByRole('button', { name: '신고 접수' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '사용자 차단', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '사용자 차단', exact: true })
    .click()
  await page.goto('/community?search=Safety')
  await expect(
    page.getByRole('heading', { name: `Safety ${suffix}` }),
  ).toHaveCount(0)
  await page.goto('/profile')
  await page.getByText('차단한 사용자 관리', { exact: true }).click()
  await page.getByRole('button', { name: '차단 해제', exact: true }).click()
  await page.goto(`/posts/${post.id}`)
  await expect(
    page.getByRole('heading', { name: `Safety ${suffix}` }),
  ).toBeVisible()
  await page.evaluate(() => sessionStorage.clear())
  await login(page)
  await page.goto('/admin/reports')
  await page.getByRole('button', { name: '검토·처리' }).first().click()
  await page.getByLabel('처리 사유').fill('운영 정책에 따라 숨김 처리')
  await page.getByRole('button', { name: '처리 확정' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByText('운영 정책에 따라 숨김 처리', { exact: true }),
  ).toBeVisible()
  await page.screenshot({
    path: 'test-results/moderation-desktop.png',
    fullPage: true,
  })
  await page.goto(`/posts/${post.id}`)
  await expect(page.getByRole('alert')).toBeVisible()
})

test('local email verification and one-time password reset', async ({
  page,
  request,
}) => {
  const suffix = Date.now().toString()
  const email = `recover-${suffix}@example.com`
  await request.post('/api/v1/auth/signup', {
    data: { email, nickname: `복구 팬 ${suffix}`, password: 'Stage-test-123!' },
  })
  await login(page, email)
  await page.goto('/profile')
  await page.getByRole('button', { name: '이메일 인증 안내 받기' }).click()
  const fs = await import('node:fs')
  const path = await import('node:path')
  const root = path.resolve('.e2e-mail')
  function message(kind: string) {
    if (!fs.existsSync(root)) return null
    for (const folder of fs.readdirSync(root)) {
      for (const file of fs.readdirSync(path.join(root, folder))) {
        const mail = JSON.parse(
          fs.readFileSync(path.join(root, folder, file), 'utf8'),
        )
        if (mail.to === email && mail.kind === kind) return mail
      }
    }
    return null
  }
  await expect.poll(() => message('verify')?.link).toBeTruthy()
  const verification = new URL(message('verify').link)
  await page.goto(verification.pathname + verification.search)
  await page.getByRole('button', { name: '인증 완료하기' }).click()
  await expect(
    page.getByText('이메일 인증이 완료되었습니다.', { exact: true }),
  ).toBeVisible()
  await page.goto('/forgot-password')
  await page.getByLabel('이메일', { exact: true }).fill(email)
  await page.getByRole('button', { name: '재설정 안내 받기' }).click()
  await expect.poll(() => message('reset')?.link).toBeTruthy()
  const reset = new URL(message('reset').link)
  await page.goto(reset.pathname + reset.search)
  await page
    .getByLabel('새 비밀번호', { exact: true })
    .fill('Recovered-stage-123!')
  await page
    .getByLabel('새 비밀번호 확인', { exact: true })
    .fill('Recovered-stage-123!')
  await page
    .getByRole('button', { name: '비밀번호 재설정', exact: true })
    .click()
  await expect(
    page.getByText(
      '비밀번호를 변경했습니다. 모든 기기에서 로그아웃되었습니다.',
      { exact: true },
    ),
  ).toBeVisible()
  await page.evaluate(() => sessionStorage.clear())
  await login(page, email, 'Recovered-stage-123!')
  await page.goto('/dashboard')
  await expect(
    page.getByRole('heading', { name: '나의 팬덤 대시보드.' }),
  ).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/dashboard-mobile.png',
    fullPage: true,
  })
})

test('recovery keyboard access and reduced motion on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/forgot-password')
  await page.getByLabel('이메일', { exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: '재설정 안내 받기' }),
  ).toBeFocused()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'test-results/recovery-keyboard-mobile.png',
    fullPage: true,
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  expect(
    await page
      .locator('.main-content')
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none')
  const moving = await page
    .locator('.sound-bars span')
    .evaluateAll((items) =>
      items.some((el) => getComputedStyle(el).animationName !== 'none'),
    )
  expect(moving).toBe(false)
})
