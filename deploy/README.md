# STAGE deployment preparation

No deployment is performed by these files. Use the existing FastAPI, React and PostgreSQL services.

1. Set a private DATABASE_URL, unique random JWT_SECRET_KEY (32+ characters), DEBUG=false,
   an exact CORS_ORIGINS allowlist (or [] with a same-origin proxy), and a persistent MEDIA_ROOT.
   The Docker Compose password in the project is for local development, not production.
2. Use `uv sync --locked`, review migration SQL (`uv run alembic upgrade head --sql`), take a DB
   backup, then `uv run alembic upgrade head`. Never remove or initialize an existing DB volume.
3. Use `npm --prefix frontend ci` and `npm --prefix frontend run build`. Serve `frontend/dist`
   with an SPA fallback. Default API path is `/api/v1`; keep it on the same origin if possible.
4. Run uvicorn on an internal address and put HTTPS in front of it. `nginx.conf` is a same-host
   example listening on 8080; it does not set up a certificate or TLS edge. Change the domain,
   file root and upstream as needed. Validate with `nginx -t` in the actual target environment.
5. Trust forwarding headers only from known proxy IPs using uvicorn `--forwarded-allow-ips`.
   Do not use `*` for untrusted networks. The example overwrites X-Forwarded-For. If there is
   another TLS edge, configure real_ip only for that edge's actual addresses and carefully
   propagate the validated HTTPS scheme. Enable HSTS on the HTTPS edge after validating TLS.
6. API login/signup/refresh rate counters are atomic PostgreSQL rows shared across workers:
   default 60/30/120 requests per client IP per 300 seconds. Adjust AUTH_* variables for real
   traffic. Proxies must expose a trustworthy client address; otherwise all visitors share a
   single IP bucket. Edge rate limiting and request size limits protect before multipart parsing.
7. Back up PostgreSQL and the whole MEDIA_ROOT together. Test restoration and monitor disk,
   DB connection count, API errors, response times and rate-limit events. Run
   `uv run python -m app.cli cleanup-sessions` periodically to prune expired sessions/counters.
8. Browser tokens remain in sessionStorage for compatibility: refresh survives same-tab reload,
   not browser closure. Tokens are accessible to JavaScript, so XSS is still a material risk.
   Text rendering avoids HTML injection; the example CSP limits scripts to same-origin files.
   Do not log tokens, passwords or Authorization headers. External API hosts need explicit
   CSP connect-src and CORS changes. A cookie-based token redesign is not part of this change.
9. Authorization uses explicit Bearer headers; cookies do not automatically authorize mutations.
   The API contract remains JSON tokens and no new cookie credentials are introduced.
10. Run pytest, lint, format, build, E2E and health checks before release. Provision admin with
    `uv run python -m app.cli promote-admin EMAIL` after signup; there is no public role upgrade.

The Nginx example has not been tested on a real deployment target. DNS, HTTPS, production
credentials, access logs, backups/restore drills, monitoring and load tests remain deployment
work. Email verification/password reset have local and SMTP implementations; production SMTP delivery is unverified. Social login and push notifications remain separate extensions. Do not advertise the local test results as a production capacity or security audit.

## Additional operation tools

- `app.backup` targets the existing local stage-postgres container. Stop writers before create,
  copy the backup to encrypted off-site storage, define retention, and test a restore regularly.
  Drill restores only to a new owned temporary database, never over the service database.
- `app.monitor` is a read-only health/latency probe with a nonzero exit code on failure.
  Connect it to your own alerting system; no remote alerts have been activated.
- `app.cli remind-events` can run periodically to create deduplicated in-app reminders.
- `app.cli cleanup-media` is preview-only unless --apply is given; it preserves images in use.
- Account mail defaults to disabled. Local mail files contain sensitive links and must never
  be served by Nginx or committed. Set SMTP credentials privately and use an HTTPS FRONTEND_URL
  for production links. SMTP STARTTLS and delivery need verification against your provider.
- GitHub Actions is prepared for checks only, with dummy CI credentials. There is no deployment
  job or uploaded production secret. Run on the configured repository to validate remote CI.
- Do not reverse privacy migrations in production: old public images cannot be recalled from
  prior downloads/cache; shared legacy public passport covers must be replaced by the user.
