# STAGE 안정성·계정·운영 개선 — 2026-10-14

첨부 진단은 이전 문서를 기준으로 작성되어 있었다. 현재 코드에서 이미 구현된
인증·요청 제한·모바일·E2E·실제 API 연결은 유지하고, 부족한 운영 기능을 추가했다.
외부 배포나 기존 DB 초기화는 수행하지 않았다.

## 1단계: 안정성

- 게시글·댓글 신고와 중복 접수 방지, 운영자 검토 큐와 대상 미리보기.
- 숨김/복구/기각/영구 삭제/계정 제재 및 해제. 처리 사유와 관리자 감사 기록.
- 제재 시 기존 세션 회수; 관리자 계정은 신고 화면에서 제재 불가.
- 사용자 차단/해제; 로그인한 사용자의 글·댓글·알림 목록에 반영.
- 게시글 20회/분, 댓글 30회/분, 신고 20회/시간 제한. 기존 인증 제한 유지.
- 비공개 사진 소유자 인증, 캐시 금지, 메모리 blob 표시 및 URL 해제.
- 기존 미공유 패스포트 대표 사진 private 마이그레이션. 공개 글과 공유한 사진은
  공개 정책을 유지하고 사용자에게 비공개 교체를 안내한다.
- 숨김 글에만 연결된 사진은 공개 조회 차단; 운영자가 영구 삭제한 단독 사진은 private 처리.
- DB 쿼리 및 파라미터 로깅 비활성화. 비밀번호/원문 토큰은 로그에 남기지 않는다.

## 2단계: 계정 편의성과 UX

- 이메일 인증, 비밀번호 재설정 요청·확인 및 화면.
- 30분 만료·일회용 링크, DB 해시 저장, 재요청 시 기존 링크 무효.
- 비밀번호 재설정 시 모든 세션 회수; 제재/비활성 계정은 복구로 우회할 수 없다.
- 이메일 존재 여부와 무관한 요청 응답. 발송용 토큰은 API에 반환하지 않는다.
- 로컬 개발은 .local-mail에 소유자 권한 파일로 저장하고 외부 이메일을 보내지 않는다.
- SMTP STARTTLS 설정을 지원하나 실제 SMTP 발송은 미검증이다.
- 신고 버튼, 차단 관리, 이메일 인증 상태, 비밀번호 찾기 동선을 연결했다.

## 3단계: 팬덤 경험

- /dashboard에 팔로잉 피드·읽지 않은 알림·개인 일정·참여 라운지·패스포트를 통합.
- 패스포트 평균 만족도와 공연 기록 통계, 라운지 공연 전/후 안내.
- CLI remind-events로 팔로우/저장한 일정이 24시간 안에 시작될 때 인앱 알림 생성.
  동일 사용자·일정 알림은 중복 생성하지 않는다. 스케줄러 실제 등록은 하지 않았다.
- 외부 공식 일정 수집은 출처/이용 조건/접근 설정 없이 임의로 추가하지 않았다.

## 4단계: 운영 도구

- DB dump + 사진 + SHA256 manifest, 소유자 전용 백업 디렉터리.
- 쓰기를 멈춘 뒤 백업하도록 CLI --maintenance-confirmed를 요구한다.
- 복구 drill은 새 임시 DB만 만들고 삭제하며 서비스 DB를 덮어쓰지 않는다.
- 24시간 이상 미첨부 사진 정리: 기본 미리보기, --apply만 실제 삭제.
  글·패스포트 사용 여부를 잠금 뒤 다시 검사해 사용 중 사진을 보존한다.
- 만료된 세션·계정 토큰·요청 제한 카운터 정리 CLI.
- app.monitor 상태/지연 검사와 실패 종료 코드. 실제 외부 장애 알림은 미연결.
- GitHub Actions의 PostgreSQL·Python·Node·lint·build·pytest·Chromium E2E 설정.
  체크용 CI만 작성했고 배포나 원격 워크플로 실행은 하지 않았다.

## 검증

- pytest: 62개 통과. 기존 기능 회귀와 비공개 사진, 신고·숨김·제재·차단,
  이메일 인증, 만료·재사용·계정 복구, 알림 중복 방지·파일 정리 보존 검증.
- 브라우저: 기존 11개 + 신고/차단/관리자 검토 + 로컬 이메일/비밀번호 복구 +
  키보드·모션 감소 시나리오. 총 14개 시나리오 통과.
- TypeScript/Vite build, frontend lint/format, Ruff lint/format, Alembic 일치 검사 통과.
- 서비스 DB 백업 복구: 기존 사용자 3명 포함, 서비스 DB는 덮어쓰지 않았다.
- 별도 복구 fixture: 회원 1·글 1·댓글 1·패스포트 1·사진 2개를 실제 pg_restore로
  임시 DB에 복구했고 사진 참조/파일 체크섬 검증을 통과했다.
- 로컬 health probe 정상. 이 응답 지연은 부하/처리량 보장이 아니다.

## 주요 변경 파일

app/models/operations.py, app/api/routes/account.py, moderation.py, media.py,
community.py, notifications.py, app/services/account_mail.py, moderation.py,
maintenance.py, app/backup.py, app/monitor.py, app/cli.py, 인증·세션·설정·모델/스키마 파일.
alembic/versions/a42afa8612df_*.py, fe759efd0b2d_*.py.
frontend/src/pages/AccountRecovery.tsx, Moderation.tsx, Dashboard.tsx,
Profile.tsx, Passport.tsx, Posts.tsx, Notifications.tsx, Lounges.tsx,
frontend/src/components/Photos.tsx, Safety.tsx, frontend/src/lib/api.ts 및 라우트/타입/스타일.
tests/test_operations.py, tests/restore_drill.py, frontend/tests/platform.spec.ts,
frontend/tests/serve_backend.py, .github/workflows/ci.yml, .env.example와 문서.

## 남은 실제 운영 작업과 한계

- 실제 SMTP 수신·반송·재시도 운영 검증, 운영 DNS/HTTPS/CORS/비밀값 설정.
- 정기 백업·외부 암호화 보관·보존 정책, 정기 알림/정리 작업의 스케줄러 연결.
- 원격 CI 실행, 배포 자동화·장애 알림 시스템 연결, 운영 환경 복구 훈련과 부하 테스트.
- 소셜 로그인·브라우저 푸시·공식 일정 수집은 별도 확장이다.
- 이미 공개된 다운로드본/브라우저 캐시는 회수할 수 없다.
- 미디어 보관 권한과 백업 민감정보는 운영자가 안전하게 관리해야 한다.
- sessionStorage JSON 토큰 계약은 유지하므로 XSS 대응이 계속 중요하다.
- Chromium 모바일/키보드 테스트는 전체 접근성 인증이나 Safari/Firefox 검증을 대체하지 않는다.
