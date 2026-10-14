# STAGE Backend

FastAPI + 비동기 SQLAlchemy + PostgreSQL 기반 K-POP 아티스트·팬 커뮤니티 API입니다.
Python 3.9 이상, uv, Docker Desktop이 필요합니다.

## 실행

```bash
# 기존 .env가 없을 때만 실행
cp .env.example .env
# 출력된 값을 .env의 JWT_SECRET_KEY에 설정
uv run python -c "import secrets; print(secrets.token_urlsafe(48))"

uv sync --locked
docker compose up -d --wait
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

기존 `.env`의 DB 설정은 유지합니다. JWT 비밀키는 32자 이상이며 기본값 없이
설정해야 합니다. 이번 개발에서 로컬 `.env`에는 무작위 비밀키를 추가했습니다.
비밀키와 `.env`는 Git에 넣지 않습니다. 다른 환경에서는 별도의 키를 생성하세요.

- API 문서: http://127.0.0.1:8000/docs
- OpenAPI: http://127.0.0.1:8000/openapi.json
- API 기본 경로: `/api/v1`
- 상세 규약: [API.md](API.md)

## 구현 범위

- 회원가입, Argon2 비밀번호 해싱, JWT 로그인
- 일회용 refresh token 회전, 전체 기기 로그아웃, 즉시 세션 회수
- 내 프로필 부분 수정, 공개 프로필, 비밀번호 변경, 계정 비활성화
- 관리자 아티스트 등록·수정·삭제, 검색과 목록
- 게시글·댓글 작성·조회·수정·삭제, 작성자/관리자 권한 검사
- 게시글 좋아요, 아티스트 팔로우와 취소, 내 좋아요·팔로우·피드
- 게시글 사진 최대 6장 업로드·순서 변경·첨부 해제, WebP 변환
- 자유 이야기·공연 후기·팬아트·정보 분류와 필터
- 내 글 댓글·팔로우 아티스트 새 글/일정 알림, 읽음 관리
- 한국 시간 기준 아티스트 캘린더, 관리자 일정 관리, 관심 일정 저장
- 페이지네이션, 좋아요·댓글·팔로워 수 조회
- DB 고유 제약, 외래 키, 조회 인덱스, Alembic 마이그레이션
- CORS 허용 목록, 민감정보를 제외한 오류 응답, 요청 추적 ID

팔로우 대상은 아티스트입니다. 프로필 이미지는 HTTP(S) URL을 저장합니다.
이메일 인증·비밀번호 재설정은 로컬 메일함 및 SMTP 설정 방식으로 구현했습니다. 소셜 로그인은 별도 확장입니다.
계정 삭제 API는 비활성화 방식이며 기존 게시글·댓글을 보존합니다.

## 프런트엔드 연결

`.env`에서 허용할 출처를 JSON 배열로 설정하고 서버를 재시작합니다.

```dotenv
CORS_ORIGINS=["http://localhost:3000","http://localhost:5173"]
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=14
```

로그인 JSON 요청 후 `Authorization: Bearer <access_token>` 헤더를 사용합니다.
로그인은 폼 데이터가 아닌 JSON입니다. `/docs`의 Authorize에도 access token을
붙여 넣어 보호된 API를 호출할 수 있습니다. 브라우저의 refresh token 보관은
프런트엔드 보안 정책에 맞게 설계해야 하며, 현재 서버는 JSON으로 토큰을 반환합니다.

## 관리자

회원가입한 활성 계정에 서버 운영자가 로컬 명령으로 관리자 권한을 부여합니다.
공개 API로 가입자가 스스로 관리자 권한을 받을 수 없습니다.

```bash
uv run python -m app.cli promote-admin admin@example.com
# 만료된 세션 정리
uv run python -m app.cli cleanup-sessions
```

관리자 계정을 자동으로 만들거나 기존 사용자 권한을 변경하지 않았습니다.

## 검증

실행 중인 PostgreSQL과 최신 마이그레이션이 필요합니다.

```bash
uv run pytest -q
uv run ruff check app tests
uv run ruff format --check app tests alembic/versions
uv run alembic check
curl --fail http://127.0.0.1:8000/api/v1/health
curl --fail http://127.0.0.1:8000/api/v1/health/db
```

테스트의 쓰기는 외부 트랜잭션/SAVEPOINT로 격리하고 롤백합니다.
기존 사용자 레코드는 변경하지 않지만 ID 시퀀스에는 빈 번호가 생길 수 있습니다.
2026-10-14 검증: PostgreSQL 통합 테스트 62개 통과, Alembic 모델/스키마 차이 없음.

## 데이터베이스 관리

```bash
uv run alembic current
uv run alembic revision --autogenerate -m "describe schema change"
# 생성된 마이그레이션을 검토한 후 적용
uv run alembic upgrade head
docker compose logs --tail 100 postgres
docker compose stop
```

`docker compose stop`은 데이터를 유지합니다. PostgreSQL 18 데이터 볼륨은
`/var/lib/postgresql`에 마운트합니다. 5432 포트 충돌 시 Compose와 DATABASE_URL을
같은 포트로 수정하세요. 스키마 생성은 Alembic으로만 관리합니다.

## 배포 시 설정

운영 환경의 DB 주소, 별도 JWT 비밀키, 정확한 CORS 출처와 `DEBUG=false`를
설정합니다. HTTPS, 신뢰할 프록시 설정, 추가적인 외부 요청 제한, DB 백업, 모니터링은 배포 환경에서
설정해야 합니다. 현재 작업에서는 외부 서버 배포와 부하 테스트를 수행하지 않았습니다.

JWT 인증 구현 참고: [FastAPI 공식 보안 문서](https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/).


## 프런트엔드

`frontend/`에 실제 백엔드 API와 연결되는 React·TypeScript 프런트엔드를 추가했습니다.
백엔드 실행 후 별도 터미널에서 실행합니다.

```bash
cd frontend
npm ci
npm run dev
```

접속 주소: http://127.0.0.1:5173
홈·아티스트·커뮤니티·피드·좋아요·프로필·관리자 화면을 지원합니다.
자세한 설정과 브라우저 테스트: [frontend/README.md](frontend/README.md).

## 사진·알림·캘린더

사진은 파일당 8MB, 1600만 픽셀 이하의 정적인 JPEG·PNG·WebP만 받습니다.
실제 이미지를 검사하고 메타데이터를 제거해 긴 변 최대 2560px의 WebP로 저장합니다.
저장 위치는 `MEDIA_ROOT`(기본 `uploads/`)이며 DB와 함께 보존해야 합니다.
공개 사진 URL은 익명 조회 가능하며, visibility=private 사진은 소유자 인증이 필요합니다.
글 삭제·첨부 해제는 파일을 지우지 않습니다. 사용하지 않는 파일은 소유자가
`DELETE /api/v1/uploads/{id}`로 삭제할 수 있으며 사용 중인 파일은 409입니다.

알림은 로그인한 사용자별로 조회하며 화면에서 30초마다 갱신합니다.
자신의 활동에는 알림을 보내지 않습니다. 댓글·글·일정을 삭제하면 해당 알림도 삭제됩니다.
이메일·브라우저 푸시 알림은 포함되지 않습니다. 일정은 관리자가 직접 등록하며
외부 일정 자동 수집은 하지 않습니다. 공개 캘린더와 팔로우·관심 일정 보기를 제공합니다.

## 공연 팬 라운지와 개인 패스포트

관리자가 `kind=concert`로 일정을 등록하면 같은 ID의 팬 라운지가 열립니다.
`/lounges`에서 다가오는 공연·지난 공연을 탐색하고, 로그인 후 참여·탈퇴합니다.
참여자는 라운지에서 분류별 글·댓글·사진을 공유합니다. 탈퇴해도 작성한 글은 남습니다.

`/passport`에서 공연 시작 이후의 일정을 선택해 만족도(1~5점), 기억에 남은 곡,
감상과 대표 사진 1장을 기록합니다. 같은 공연은 계정당 한 번 기록합니다.
패스포트 내용과 새 대표 사진은 본인만 조회할 수 있습니다. 기존 공개 글과 공유된 대표 사진은 공개 상태를 유지하며 교체 안내를 표시합니다. 실제 공연 참석 여부를 인증하는 기능은 아닙니다.
일정 삭제 시 라운지 참여는 삭제되고 글은 일반 게시글로 남습니다.
개인 패스포트에는 공연 이름·아티스트·장소·시각을 복사해 두므로 기록을 보존합니다.

화면은 네이비 배경·보라/핑크 무대 조명·티켓 카드로 변경했습니다.
왼쪽 아래 조명 움직임 버튼 또는 OS의 움직임 줄이기 설정으로 애니메이션을 끌 수 있습니다.

## 사용자 동선과 운영 현황

홈과 아티스트 상세의 예정 일정은 실제 `/events` 데이터를 사용합니다.
커뮤니티는 아티스트·분류·제목 검색을 조합하고 페이지 이동 시 필터를 유지합니다.
마이페이지에서 관심 일정·참여 라운지·개인 패스포트로 이동할 수 있습니다.
`/admin`은 관리자 전용 운영 집계를 제공하며 개인 패스포트 내용은 노출하지 않습니다.

인증 요청은 클라이언트 IP별로 로그인·가입·갱신 각각 300초당 60·30·120회까지
허용합니다. 성공과 실패 모두 포함하며 초과 시 429와 Retry-After를 반환합니다.
AUTH_* 환경변수로 조정하며, PostgreSQL 카운터를 여러 프로세스에서 공유합니다.
IP 원문 대신 비밀키를 사용한 HMAC을 저장합니다. 프록시 주소 신뢰 설정이 중요합니다.

2026-10-14 최종 검증: pytest 62개, Chromium E2E 14개, 빌드·린트·포맷·Alembic 검사 통과.
변경 및 미검증 범위는 [DEVELOPMENT_REPORT.md](DEVELOPMENT_REPORT.md),
운영 설정 예시는 [deploy/README.md](deploy/README.md)를 참고하세요.

## 안전한 커뮤니티와 계정 복구

게시글·댓글 신고, 사용자 차단/해제와 관리자 `/admin/reports` 검토를 제공합니다.
운영자는 숨김·복구·기각·영구 삭제·계정 제재/해제를 처리하고 사유를 감사 기록에 남깁니다.
제재된 계정은 기존 세션도 회수되며 로그인할 수 없습니다. 글 20회/분, 댓글 30회/분,
신고 20회/시간의 사용자별 요청 제한을 적용합니다. SQL 파라미터 로깅은 비활성화합니다.

이메일 인증과 비밀번호 재설정 링크는 30분·일회용이며 DB에는 토큰 해시만 저장합니다.
재설정은 모든 세션을 회수합니다. 로컬 개발은 EMAIL_BACKEND=local,
LOCAL_MAIL_DIR=.local-mail로 발송 대신 소유자 전용 JSON 파일에 링크를 저장합니다.
폴더는 웹으로 공개하지 않고 Git에도 넣지 않습니다. 실제 이메일은 EMAIL_BACKEND=smtp와
SMTP_HOST/PORT/USER/PASSWORD/FROM 및 FRONTEND_URL 설정이 필요합니다.
SMTP STARTTLS 사용과 실제 수신 검증은 운영 설정 후 별도로 수행합니다.
기본 EMAIL_BACKEND=disabled는 발송 미설정 오류를 표시합니다.

사진은 기본 public입니다. 패스포트용 private 업로드는 소유자만 인증 헤더로 읽으며,
private/no-store 응답과 메모리 blob URL을 사용합니다. 비공개 사진을 공개 글에 붙일 수 없습니다.
이전에 공개된 다운로드본·브라우저 캐시는 회수할 수 없습니다.

## 백업·복구·유지보수

로컬 postgres 컨테이너와 DB·사진의 일관된 스냅샷을 위해 API 쓰기를 먼저 중지합니다.

```bash
uv run python -m app.backup create --maintenance-confirmed
uv run python -m app.backup verify backups/생성된폴더
uv run python -m app.backup drill backups/생성된폴더
# 실제 데이터와 사진이 있는 임시 DB로 복구 검증
uv run python -m tests.restore_drill
# 상태·응답 지연 확인; 실패 시 종료 코드 1
uv run python -m app.monitor
# 24시간 이상 미첨부 사진 미리보기; 실제 삭제는 --apply
uv run python -m app.cli cleanup-media
# 팔로우·저장한 일정의 24시간 전 알림, 반복 호출 중복 방지
uv run python -m app.cli remind-events
```

백업은 소유자 권한으로 저장하며 DB dump·사진·SHA256 manifest를 포함합니다.
복구 검증은 새 임시 DB만 생성·삭제하고 기존 서비스 DB를 덮어쓰지 않습니다.
운영 DB 주소/컨테이너 변경과 암호화된 외부 백업·보존 기간·정기 실행 설정은 별도입니다.
CI는 `.github/workflows/ci.yml`에 준비했으며 원격 실행은 아직 하지 않았습니다.
팬덤 대시보드는 `/dashboard`에서 실제 피드·개인 일정·알림을 모아봅니다.
상세 결과: [OPERATIONS_REPORT.md](OPERATIONS_REPORT.md).
