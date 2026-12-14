# Security Summary

A full codebase, dependency, database, and live runtime audit was performed across the **ExamFlow** platform (`server.ts`, `server/security/*`, `server/db/*`, `server/solver/*`, and `src/*`) prior to publishing. Six verified security and reliability gaps were resolved in place, and every route, frontend view, and encrypted MySQL database connection was verified end-to-end.

## Resolved Findings & Remediations

1. **Rate-Limiter Spoofing, Audit-Log IP Storage & Revoked-Token Growth (`server/security/auth.ts`, `server.ts`, `src/components/SecuritySafeguardsModal.tsx`)**
   - **What was hardened**: Replaced client-supplied leftmost `X-Forwarded-For` header parsing in `createRateLimiter` with Express-verified `req.ip || req.socket.remoteAddress`, removed raw client IP recording from rate-limit audit entries, switched `revokedJtis` from an unbounded `Set` to an expiration-pruned `Map<string, number>`, enforced strict 32-char hex salt / 128-char hex digest validation in `verifyPasscodeScrypt`, and restricted `GET /api/security/summary` so `auditEvents` are only returned to authenticated Coordinator sessions (showing a clear lock notice in `SecuritySafeguardsModal.tsx` for read-only viewers).
2. **Referential Integrity & Bounds Enforcement on Schedule & Enrollment Routes (`server.ts`, `server/security/validation.ts`)**
   - **What was hardened**: Added strict duplicate `courseId` rejection, finite integer clamping (`Number.isFinite`) for `assignedSeats` and student seat ranges (`1..5000`), and entity-existence checks verifying `courseId`, `timeslotId`, `roomId`, allocation `roomId`, and `invigilatorId` against the active dataset in `POST /api/schedule/validate`, `PUT /api/schedule`, and `POST /api/enrollments`. Also capped CSV bulk-import row keys at 30 keys per row in `POST /api/import`.
3. **Strict Numeric & Calendar Validation in CSV Bulk Import (`server/db/store.ts`)**
   - **What was hardened**: Added finite integer clamping (`enrolledCount` `1..5000`, `durationMinutes` `30..480`, `capacity` `1..2500`, `dayIndex` `0..60`, `yearLevel` `1..10`) and strict `YYYY-MM-DD` / `HH:MM` regex + calendar date parsing in `bulkImport` and `recomputeCourseCounts`, preventing `NaN` values or malformed timestamps from triggering SQL errors.
4. **Hardened Response Headers & Auth Cache Control (`server.ts`)**
   - **What was hardened**: Added `X-Permitted-Cross-Domain-Policies: none` and `X-DNS-Prefetch-Control: off` globally alongside `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin` (preserving iframe preview compatibility), plus `Cache-Control: no-store, private` and `Pragma: no-cache` on `/api/auth/*` and `/api/security/*`.
5. **CSV Formula Injection, ICS Control Sanitization & Prototype-Key Filtering (`src/utils/exports.ts`)**
   - **What was hardened**: Updated `escapeCsvCell` to prefix leading-whitespace formula payloads (`/^\s*[=+\-@\t\r]/`) and quote `\r`-containing cells, hardened `formatIcsDateTime` to strip all non-digit characters before formatting `DTSTART`/`DTEND`, and filtered `__proto__`, `constructor`, and `prototype` headers in `parseCsvText`.
6. **UI Modal State & Layout Consistency (`src/components/CsvImportModal.tsx`, `src/components/WorkspaceView.tsx`, `src/components/HeroOverview.tsx`, `src/components/BenchmarksView.tsx`, `src/components/ToastContainer.tsx`)**
   - **What was hardened**: Synchronized `CsvImportModal` tab/template state via `useEffect` on open or tab change, widened the inline Room editor grid in `WorkspaceView` so action buttons never clip, and aligned remaining light/dark borders and hover surfaces across `HeroOverview`, `BenchmarksView`, and `ToastContainer`.

### Safeguards Verified

| Security Domain | Verified Implementation |
| --- | --- |
| **Coordinator Authentication** | Salted `scrypt` passcode verification with timing-safe comparison; HMAC-SHA256 Bearer tokens held exclusively in React memory (never persisted to `localStorage`/`sessionStorage`); explicit `logout` revocation with expiry pruning. |
| **Database & Transport** | Active MySQL connection verified healthy over `TLSv1.2+` (`databaseTls: true`); every read/write uses parameterized `mysql2` queries and whitelisted static table/column identifiers. |
| **Input & Export Sanitization** | Strict type, length, finite-number, and referential-integrity validation across all mutation routes; formula-injection escaping and prototype-pollution guards in CSV/ICS utilities. |
| **Abuse & Cross-Origin Defense** | Sliding-window rate limiters keyed by proxy-verified `req.ip`; Same-Origin mutation guard blocking mismatched `Origin` headers; `no-store` headers on auth and security summary endpoints. |
| **Client & Dependency Hygiene** | `bun audit` verified **0 vulnerabilities across 275 packages**; zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `window.open`/`window.alert` calls; `.env` and `.data/` gitignored. |

---

## PoC Verification

All checks were executed against the compiled TypeScript codebase and live Express server on `http://127.0.0.1:3000`:

1. **Build, Typecheck & Dependency Audit**
   - `bun audit` → `0 vulnerabilities` across 275 packages.
   - Vite production build (`compile_applet`) → succeeded cleanly.
   - TypeScript typecheck (`tsc --noEmit` via `lint_applet`) → exited cleanly with zero errors.

2. **Public Read Endpoints & Encrypted Database Health**
   - `GET /`, `GET /api/health`, `GET /api/auth/status`, `GET /api/state`, `GET /api/conflict-graph`, `GET /api/benchmarks`, `GET /api/preferences`, and `GET /api/security/summary` all returned **HTTP 200**.
   - `GET /api/health` returned `{"status":"ok","database":{"engine":"mysql","provider":"mysql","tlsEncrypted":true,"healthy":true}}`.

3. **Security Headers & Unauthenticated Audit-Log Scoping**
   - Response headers on `/api/auth/status` confirmed: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `X-DNS-Prefetch-Control: off`, `Cache-Control: no-store, private` (and no `X-Frame-Options` blocking iframe preview).
   - Unauthenticated `GET /api/security/summary` returned `"sessionAuthenticated":false,"auditEvents":[]`.

4. **Authorization, Same-Origin & Referential Integrity Rejections**
   - Unauthenticated `PUT /api/schedule` → **HTTP 401**
   - Unauthenticated `POST /api/schedule/solve` → **HTTP 401**
   - Unauthenticated `POST /api/enrollments` → **HTTP 401**
   - Forged cross-origin `POST /api/preferences` (`Origin: https://evil.example`) → **HTTP 403**
   - Unknown `courseId` / `timeslotId` / `roomId` in `POST /api/schedule/validate` → **HTTP 400** (`Schedule references an unknown course, time slot, or room.`)
   - Duplicate `courseId` in `POST /api/schedule/validate` → **HTTP 400** (`Duplicate schedule entry for course C1.`)
   - Unknown `courseId` in `POST /api/preferences` → **HTTP 400** (`Referenced course or time slot does not exist.`)
