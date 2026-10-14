# API 규약

기본 경로는 `/api/v1`입니다. 정확한 입력·응답 스키마와 호출 예제는 `/docs`에서
확인할 수 있습니다. 모든 시각은 타임존이 있는 ISO 8601입니다.

## 인증과 프로필

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/auth/signup` | 없음 | email, password(8~128자), nickname(공백 제거 후 2~50자); 201 |
| POST | `/auth/login` | 없음 | JSON email, password; access_token, refresh_token, token_type, expires_in |
| POST | `/auth/refresh` | 없음 | JSON refresh_token; 새 토큰 쌍 발급 |
| POST | `/auth/logout` | 사용자 | 모든 기기 세션 삭제; 204 |
| GET | `/users/me` | 사용자 | 이메일·권한을 포함한 내 프로필 |
| PATCH | `/users/me` | 사용자 | nickname, bio(1000자), avatar_url 중 지정한 필드만 수정 |
| POST | `/users/me/password` | 사용자 | current_password, new_password; 모든 세션 회수; 204 |
| DELETE | `/users/me` | 사용자 | JSON current_password; 계정 비활성화·모든 세션 회수; 204 |
| GET | `/users/{user_id}` | 없음 | 활성 사용자의 공개 프로필; 이메일·권한 제외 |

`avatar_url: null`은 이미지 URL을 비웁니다. 닉네임·소개에 null을 넣거나 빈 수정
요청을 보내면 422입니다. 소개를 비우려면 `bio: ""`를 사용합니다.

access token은 기본 30분, 세션과 refresh token은 로그인 시점부터 기본 14일입니다.
refresh token은 DB에 SHA-256 해시로 저장하며 성공적인 갱신 시 교체합니다.
이전 refresh token 재사용은 401입니다. 갱신은 세션의 절대 만료를 연장하지 않습니다.
기존 access token은 자신의 만료까지 유효하지만 로그아웃·비밀번호 변경·비활성화로
세션이 회수되면 즉시 거부됩니다. 로그아웃 이후에는 새로 로그인해야 합니다.

## 아티스트와 팔로우

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/artists` | 없음 | 목록, search(이름 검색), limit, offset |
| POST | `/artists` | 관리자 | name, slug, description, image_url; 201 |
| GET | `/artists/{artist_id}` | 없음 | 상세·follower_count |
| PUT | `/artists/{artist_id}` | 관리자 | 아티스트 정보 교체; name/slug 필수 |
| DELETE | `/artists/{artist_id}` | 관리자 | 게시글이 없으면 삭제; 204 |
| PUT | `/artists/{artist_id}/follow` | 사용자 | 팔로우; 204 |
| DELETE | `/artists/{artist_id}/follow` | 사용자 | 팔로우 취소; 204 |
| GET | `/users/me/follows` | 사용자 | 팔로우한 아티스트 목록 |
| GET | `/users/me/feed` | 사용자 | 팔로우한 아티스트의 게시글 목록 |

slug는 1~100자의 소문자 영문·숫자·하이픈이며 고유합니다. 아티스트에 게시글이
있으면 삭제는 409입니다. image_url과 avatar_url은 HTTP(S) URL, 최대 2048자입니다.

## 게시글·댓글·좋아요

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/posts` | 없음 | artist_id, author_id, search(제목), limit, offset |
| POST | `/posts` | 사용자 | title, content, 선택적 artist_id; 201 |
| GET | `/posts/{post_id}` | 없음 | 상세·like_count·comment_count |
| PATCH | `/posts/{post_id}` | 작성자/관리자 | title과 content 모두 지정; artist_id 변경 불가 |
| DELETE | `/posts/{post_id}` | 작성자/관리자 | 댓글·좋아요도 함께 삭제; 204 |
| PUT | `/posts/{post_id}/like` | 사용자 | 좋아요; 204 |
| DELETE | `/posts/{post_id}/like` | 사용자 | 좋아요 취소; 204 |
| GET | `/users/me/likes` | 사용자 | 좋아요한 게시글 목록 |
| GET | `/posts/{post_id}/comments` | 없음 | 댓글 목록, limit, offset |
| POST | `/posts/{post_id}/comments` | 사용자 | content; 201 |
| PATCH | `/comments/{comment_id}` | 작성자/관리자 | content 수정 |
| DELETE | `/comments/{comment_id}` | 작성자/관리자 | 댓글 삭제; 204 |

title은 공백 제거 후 1~200자, 게시글 content는 1~20000자, 댓글 content는
1~2000자입니다. 작성자 ID는 인증 사용자에서 결정하며 요청으로 지정할 수 없습니다.
artist_id를 생략하거나 null로 넣으면 일반 커뮤니티 글이 됩니다.
좋아요와 팔로우 PUT/DELETE는 같은 요청을 반복해도 중복 저장하지 않습니다.

## 목록과 오류

목록 응답은 `{items, total, limit, offset}`입니다. limit 기본값 20, 최대 100이며
offset 기본값 0, 최대 1000000입니다. 게시글·아티스트는 ID 내림차순, 댓글은
ID 오름차순입니다. search는 대소문자를 구분하지 않는 부분 문자열 검색입니다.

| 상태 | 의미 |
|---|---|
| 401 | 인증 누락·잘못된 로그인·토큰 만료·회수·비활성 계정 |
| 403 | 관리자 또는 작성자 권한 부족 |
| 404 | 존재하지 않거나 공개할 수 없는 대상 |
| 409 | 이메일/닉네임/slug 중복 또는 외래 키 충돌 |
| 422 | 입력 검증 실패; 제출한 비밀번호·토큰 등 원본 입력 제외 |
| 503 | DB 연결 또는 처리 실패; 내부 SQL 제외 |

일반 오류는 `{detail: 문자열}`, 검증 오류는 `{detail: 오류 배열}`입니다.
204 응답은 본문이 없습니다. 응답의 `X-Request-ID`는 요청 추적용입니다.
인증·내 정보 API에는 `Cache-Control: no-store`를 설정합니다.

## 사진과 게시글 분류

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/uploads` | 사용자 | multipart/form-data의 file; 201, `{id,url,width,height}` |
| GET | `/media/{id}` | 없음 | WebP 이미지; public은 익명, private은 소유자 Bearer 인증 |
| DELETE | `/uploads/{id}` | 소유자 | 사용하지 않는 사진 삭제; 사용 중 409, 성공 204 |

정적인 JPEG·PNG·WebP, 파일당 8MB·1600만 픽셀 이하입니다. 잘못된 형식은 415,
용량/해상도 초과는 413입니다. 메타데이터를 제거하고 최대 2560px WebP로 변환합니다.
게시글 생성/수정에 `image_ids: [업로드 id]`를 전달하면 순서대로 최대 6장을 첨부합니다.
다른 사용자의 사진을 새로 첨부할 수 없습니다. 수정 시 생략/null은 기존 첨부 유지,
빈 배열은 모두 해제합니다. 응답의 `images`에는 `{id,url,width,height}` 배열이 포함됩니다.

`category`는 `free`(기본), `review`, `fanart`, `info` 중 하나입니다.
`GET /posts?category=review`처럼 검색·아티스트 필터·페이지네이션과 함께 사용할 수 있습니다.
기존 게시글은 `free`로 분류됩니다.

## 알림

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/notifications` | 사용자 | 내 알림 목록; unread_only, limit, offset |
| PUT | `/notifications/read-all` | 사용자 | 모두 읽음; 204 |
| PUT | `/notifications/{id}/read` | 사용자 | 하나 읽음, 갱신된 알림 반환 |

목록에는 `unread_count`가 추가됩니다. 항목은 id, kind(post/comment/schedule), title,
message, href, read_at, created_at을 포함합니다. 다른 사용자의 알림은 404입니다.
내 게시글의 다른 사용자 댓글, 팔로우한 아티스트의 새 게시글·새 일정에 생성합니다.
자신의 활동은 제외합니다. 읽음 처리는 반복 호출해도 안전합니다.

## 아티스트 일정

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/events` | 없음 | artist_id, starts_after, starts_before, limit, offset |
| GET | `/events/{id}` | 없음 | 일정 상세 |
| POST | `/events` | 관리자 | 일정 등록; 201 |
| PUT | `/events/{id}` | 관리자 | 일정 전체 수정 |
| DELETE | `/events/{id}` | 관리자 | 관심 저장·알림 함께 삭제; 204 |
| GET | `/users/me/events` | 사용자 | 팔로우 아티스트 일정; saved_only=true면 관심 일정 |
| PUT | `/events/{id}/save` | 사용자 | 관심 일정 저장; 204 |
| DELETE | `/events/{id}/save` | 사용자 | 관심 일정 취소; 204 |

등록/수정 필수값은 artist_id, title, starts_at이며 kind 기본값은 other입니다.
kind는 comeback, concert, broadcast, birthday, other입니다. description, location,
link_url(HTTP/S), ends_at은 선택입니다. 시각은 시간대가 포함된 ISO 8601이며
ends_at은 starts_at보다 빠를 수 없습니다. 조회 구간은 시작 포함·끝 제외,
시작 시각 오름차순입니다. 응답에는 artist_name, is_saved가 포함되며 공개 조회의
is_saved는 false입니다. 로그인한 사용자의 저장 상태는 `/users/me/events?saved_only=true`로 확인합니다.

## 공연 팬 라운지

공연(kind=concert) 일정과 같은 ID로 라운지를 제공합니다.

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/lounges` | 없음 | period=upcoming/past, limit, offset; 생략 시 전체 |
| GET | `/lounges/{event_id}` | 없음 | 공연 상세, member_count, post_count |
| GET | `/users/me/lounges` | 사용자 | 내가 참여한 라운지, limit, offset |
| PUT | `/lounges/{event_id}/join` | 사용자 | 참여; 중복 없이 204 |
| DELETE | `/lounges/{event_id}/join` | 사용자 | 탈퇴; 작성한 글 유지, 204 |

`POST /posts`에 선택적 event_id를 전달하면 라운지 글을 작성합니다.
참여자만 작성 가능하며 artist_id 생략 시 공연의 아티스트로 설정합니다.
다른 아티스트를 지정하면 422입니다. `GET /posts?event_id=...`로 분류·검색과 함께
조회할 수 있습니다. 응답에는 event_id가 포함됩니다. 수정으로 라운지를 변경할 수 없습니다.
일정 삭제 시 기존 글의 event_id는 null이 됩니다. 일반 게시글의 기능·권한은 동일합니다.

## 개인 공연 패스포트

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/users/me/passport` | 사용자 | 본인 기록, limit, offset |
| POST | `/users/me/passport` | 사용자 | 공연 기록; 201 |
| GET | `/users/me/passport/{id}` | 소유자 | 개인 기록 상세 |
| PUT | `/users/me/passport/{id}` | 소유자 | 기록 전체 수정 |
| DELETE | `/users/me/passport/{id}` | 소유자 | 기록 삭제; 204 |

생성 필수값 event_id는 시작된 공연만 허용하며, 계정당 같은 공연 중복 생성은 409입니다.
생성·수정 값은 rating(1~5, 기본5), note(최대10000), favorite_song(최대200),
cover_id(직접 업로드한 사진 1장, null이면 해제)입니다. PUT에서는 생략된 선택값을
기본값으로 덮어씁니다. 응답에는 공연 이름·아티스트·장소·시각 사본과 cover 정보가 포함됩니다.
다른 사용자의 기록은 관리자에게도 404입니다. 일정이 삭제되어도 기록 사본은 보존됩니다.
기본 public 새 패스포트 대표 사진은 private이며 소유자만 조회 가능합니다. 패스포트에 사용하는 사진은 첨부 해제/기록 삭제 전까지 파일 삭제가 409입니다.

## 운영 현황과 인증 요청 제한

`GET /admin/overview`는 관리자 전용입니다. active_users, artists, posts, comments,
events, concerts, lounge_memberships의 실제 정수 집계를 반환합니다. 일반 계정은 403,
미인증은 401이며 사용자 이메일·개인 패스포트 내용은 포함하지 않습니다.

기존 인증 요청·응답 형식은 그대로입니다. 신뢰할 클라이언트 IP별로 로그인, 가입,
갱신을 각각 AUTH_LOGIN_LIMIT/AUTH_SIGNUP_LIMIT/AUTH_REFRESH_LIMIT까지 허용합니다.
창 길이는 AUTH_WINDOW_SECONDS입니다. 기본값은 300초당 60/30/120회이며 성공·실패를
모두 계산합니다. 초과 시 429와 Retry-After(초)를 반환합니다. PostgreSQL의 원자적
갱신을 사용하므로 동일 DB를 이용하는 서버 프로세스에서 같은 카운터를 공유합니다.

## 신고·차단·제재

- POST /reports: 사용자, target_type(post/comment), target_id, reason(spam/abuse/privacy/copyright/other), detail. 같은 대상 중복 신고는 409, 본인 신고는 422.
- GET /admin/reports: 관리자, status(open/resolved/dismissed), limit, offset. 대상 미리보기 포함.
- PUT /admin/reports/{id}: 관리자, action(hide/restore/dismiss/delete/suspend/unsuspend), note(필수). 감사 기록과 함께 처리.
- GET /admin/moderation-audit: 관리자, 페이지네이션된 처리 기록.
- PUT/DELETE /users/{id}/block: 사용자 차단/해제, 반복 안전, 204.
- GET /users/me/blocks: 개인 차단 목록, limit, offset.

숨긴 콘텐츠는 공개 목록/상세에서 제외하고 계정 제재는 세션을 회수합니다.
차단은 로그인한 사용자의 게시글·댓글 조회와 알림 목록에 적용됩니다.
공개 조회도 Bearer 헤더가 있으면 인증·개인 필터를 적용합니다.
글/댓글/신고 요청 제한 초과는 429입니다.

## 비공개 사진

POST /uploads?visibility=private로 업로드합니다. 기본값은 public이며 응답에 visibility를 추가합니다.
GET /media/{id}는 private 사진을 소유자의 유효한 Bearer 토큰에만 반환하고 다른 사용자와
익명은 404입니다. private/no-store, Vary: Authorization을 설정합니다.
private 사진은 게시글 첨부가 422입니다. 패스포트에는 직접 업로드한 비공개 사진을 사용합니다.
공개 업로드라도 공개 글에서 사용하지 않은 사진은 패스포트 저장 시 private로 전환합니다.
게시글에 사용 중인 public 사진은 새 private 사진으로 업로드해야 합니다.
기존 패스포트 사진 중 공개 글과 공유되지 않은 사진은 마이그레이션으로 private 처리했습니다.

## 이메일 인증·비밀번호 재설정

- POST /auth/email-verification/request: 로그인 사용자, 202.
- POST /auth/email-verification/confirm: token, 성공 204.
- POST /auth/password-reset/request: email, 존재 여부와 무관하게 같은 202 응답.
- POST /auth/password-reset/confirm: token, new_password(8~128), 성공 204 및 모든 세션 회수.

링크는 30분 만료·일회용, 재요청 시 이전 링크 무효. 만료/재사용은 400입니다.
메일 미설정은 503, 과도한 요청은 429입니다. 발송 토큰은 API에서 반환하지 않습니다.
/users/me 응답에 email_verified를 추가합니다. 기존 회원 로그인에 인증을 강제하지 않습니다.
