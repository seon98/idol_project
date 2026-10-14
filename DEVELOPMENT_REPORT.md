# STAGE 지침서 반영 결과 — 2026-10-14

## 1. 프로젝트 분석

FastAPI·React/TypeScript·PostgreSQL·SQLAlchemy·Alembic 구조와 uv/npm 실행 환경을 유지했다.
README, API 규약, 환경 예시, 의존성/lock 파일, Compose, Alembic 설정, HTTP 예시와
인증·서비스·모델·스키마·라우터·UI·테스트 코드를 비교했다. 기존 51개 DB 통합 테스트,
TypeScript 및 빌드, Ruff, Alembic 검사에서 기준 오류는 없었다.
회원·아티스트·글·댓글·사진·좋아요·팔로우·알림·일정·라운지·패스포트는 실제 구현이었다.
홈의 예정 일정, 아티스트 필터, 마이페이지 동선, 운영 집계, 인증 요청 제한과
운영 설정 설명을 보완할 필요가 있었다. 새로운 앱으로 교체하거나 중복 기능을 만들지 않았다.

## 2. 구현 및 수정

- 홈과 아티스트 상세: 실제 예정 일정, 캘린더 상세·공연 라운지 링크.
- 커뮤니티: 아티스트 필터를 분류·검색·페이지네이션과 조합하고 URL 상태 유지.
- 마이페이지: 저장한 일정·참여 라운지 일부 미리보기, 실제 전체 수와 패스포트 연결.
- 관리자: `/admin/overview`와 `/admin` 화면에서 실제 운영 집계. 개인 기록은 조회하지 않음.
- 접근성: 본문 포커스, 스켈레톤 로딩, 짧은 페이지 진입 모션, 감소 설정 유지.
- 디자인: 다크 테마용 브라우저 theme-color, 사실상의 인기 순위처럼 보이던 일련번호 제거.
- 보안: DB 기반 원자적 IP별 인증 요청 제한, 429/Retry-After, HMAC 카운터 키.
- 보안 헤더: nosniff, frame deny, referrer policy, browser device permission restrictions.
- 운영 문서: HTTPS 앞단, CSP, SPA fallback, 사진 요청 크기 제한, 프록시 IP 신뢰,
  백업/복구·모니터링·토큰 저장 방식과 미검증 범위.

## 3. 변경 파일

Backend: app/api/routes/auth.py, admin.py, app/api/router.py, app/main.py,
app/core/config.py, app/models/auth_throttle.py, app/models/__init__.py,
app/services/throttle.py, app/cli.py.

Migration: alembic/versions/5a1e20c7df80_add_shared_authentication_request_limits.py.

Frontend: src/components/UpcomingEvents.tsx, PersonalHub.tsx, Layout.tsx, ui.tsx;
src/pages/Home.tsx, Artists.tsx, Community.tsx, Profile.tsx, AdminOverview.tsx;
src/App.tsx, src/lib/auth.tsx, src/styles.css, index.html.

Tests: tests/test_hardening.py, frontend/tests/platform.spec.ts.
Docs/config: .env.example, API.md, README.md, frontend/README.md, test_main.http,
deploy/nginx.conf, deploy/README.md, this report.

## 4. 검증 결과

- pytest: 54 passed (기존 51 + 요청 제한/만료/범위 분리/관리자 권한/헤더 검사).
- Chromium E2E: 11 passed (기존 10 + 예정 일정/복합 필터/마이페이지/운영 현황).
- TypeScript + Vite production build: 성공.
- frontend lint, Prettier, Ruff lint/format: 통과.
- Alembic: 모델/스키마 차이 없음.
- 주요 시나리오: 가입·로그인·토큰 갱신/회수, 팔로우, 글/사진/댓글/좋아요,
  일정 저장·관리, 알림 읽음, 라운지 참여, 패스포트 기록·권한, 프로필·계정 관리.
- 모바일: 390px 관리자 및 마이페이지 가로 넘침 없음; 스크린샷 확인.

## 5. 발견하고 수정한 사항

예정 일정을 홈에서 탐색할 수 없던 점, 커뮤니티의 아티스트 선택 누락,
개인 서비스가 마이페이지와 연결되지 않았던 점, 실제 운영 집계 누락을 보완했다.
인증 요청 제한 부재와 브라우저 헤더 일부 누락을 해결했다.
HTTP 예시에 남아 있던 존재하지 않는 `/hello/User`를 실제 읽기 전용 API로 바꿨다.
추가 테스트의 첫 실행에서는 가입 요청에 사용자 응답 객체를 잘못 전달해 422가 발생했다.
테스트 픽스처의 실제 가입 payload를 사용하도록 고쳐 의도한 429 검증을 통과했다.

## 6. 호환성 및 DB 보호

기존 API 엔드포인트, JSON 토큰 응답, 데이터 목록 형식, 기존 권한 정책을 유지했다.
JWT·Argon2·refresh rotation·sessionStorage 보관 정책을 교체하지 않았다.
새 운영 API와 초과 인증 요청에 대한 429만 추가했다.
마이그레이션은 auth_throttles 새 테이블 및 인덱스 생성만 수행한다.
기존 테이블/회원/게시글/기록을 삭제하거나 초기화하지 않았다.
브라우저 테스트는 자체 등록한 임시 DB와 업로드 폴더만 사용·정리한다.

## 7. 별도 확장 및 미검증

이메일 인증, 비밀번호 재설정, 소셜 로그인, 푸시 알림은 이번 범위에 포함되지 않는다.
운영 DNS·TLS·프록시 설정·비밀값·백업 복구 훈련·모니터링·부하 테스트는 미실행이다.
Nginx 예시는 실제 배포 환경에서 nginx -t와 CSP/HTTPS/IP 전달을 검증해야 한다.
Firefox/Safari 브라우저 호환성, 전문 침투 테스트와 성능 용량 검증은 미실행이다.
따라서 자동화 테스트 통과를 상용 운영 보안/처리량 인증으로 표현하지 않는다.
패스포트 내용은 비공개지만 사진 URL은 기존 정책대로 공개이다.

## 8. 로컬 실행

루트에서 `uv sync --locked`, `docker compose up -d --wait`,
`uv run alembic upgrade head`, `uv run uvicorn app.main:app --reload`.
다른 터미널에서 `npm --prefix frontend ci`, `npm --prefix frontend run dev`.
웹: http://127.0.0.1:5173/ . API 문서: http://127.0.0.1:8000/docs .
기존 .env를 덮어쓰지 않으며, 새 환경은 .env.example의 비밀키 자리표시자를 교체한다.

## 9. 배포 전 설정

운영 DATABASE_URL/JWT 비밀키, DEBUG=false, CORS 허용 출처, 영속 MEDIA_ROOT,
HTTPS, 신뢰할 프록시 IP, 백업·모니터링과 AUTH_* 요청 제한 값을 설정한다.
비밀값을 Git에 넣지 않고 multipart 파싱 전 크기 제한을 프록시에서 적용한다.
세션/제한 카운터 정리 CLI는 만료 항목만 제거한다.
자세한 절차와 설정 예시는 deploy/README.md를 참고한다. 외부 배포는 수행하지 않았다.
