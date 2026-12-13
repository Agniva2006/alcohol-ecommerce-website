# 🛠️ Sip & Savor — Complete Fix List Before Deployment

> **Status:** Core product complete and verified locally (19/19 unit tests, ESLint clean, production build passes, full portal E2E smoke passed).
> This file is the **remaining work list**, prioritized. Tier 1 blocks launch; Tier 2 is week-1; Tier 3 is post-launch polish.

Project root: `D:\resume_projects\alcohol-ecommerce-website-main\alcohol-ecommerce-website-main`

---

## 🔴 TIER 1 — MUST FIX BEFORE DEPLOYMENT

> **✅ Code complete (2026-12-13):** Items 1–6 implemented and verified (Prisma Postgres schema + initial migration generated, production seed guard tested, deploy configs updated, retailer Offers/Notifications pages built, layout names/links fixed). **Remaining Tier 1 actions are account-side only:** #7 paste env vars into Render/Vercel dashboards, #8 register the Razorpay webhook in the dashboard, #9 production smoke test after deploy.

### 1. Switch database from SQLite to PostgreSQL + create migrations
- **File:** `backend/prisma/schema.prisma` (datasource, ~line 9)
- **Change:** `provider = "sqlite"` → `provider = "postgresql"`
- **Steps:**
  1. Create a free Postgres database (Neon: neon.tech → connection string with `?sslmode=require`)
  2. Set `DATABASE_URL=<neon connection string>` in `backend/.env`
  3. Run `npx prisma migrate dev --name init` from `backend/` — creates `backend/prisma/migrations/`
  4. Run `npm run seed` against the new DB to verify
- **Why:** SQLite file (`backend/prisma/dev.db`) is wiped on every Render/Railway redeploy
- **Done when:** `prisma/migrations/` exists, `prisma migrate deploy` works on a fresh empty database

### 2. Stop seeding demo accounts into production
- **Files:** `render.yaml` (buildCommand runs `node seed.js`), `backend/seed.js`
- **Problem:** Seed creates users with publicly known passwords (`Customer@123`, `Retailer@123`, `Rider@123`, `Admin@123`) — anyone could log in as admin on the live site
- **Fix options (pick one):**
  - Remove `node seed.js` from `render.yaml` buildCommand (seed only locally / once manually), **or**
  - Add an env guard in `seed.js`: skip demo users when `NODE_ENV=production` unless `SEED_DEMO=true`
- **Also:** change/remove the 4 demo passwords before any production seed
- **Done when:** a production deploy contains zero demo accounts (verify via `/admin/users` or DB query)

### 3. Fix deployment commands for Postgres migrations
- **Files:** `render.yaml`, `backend/Dockerfile`
- **`render.yaml` buildCommand →** `npm install && npx prisma generate && npx prisma migrate deploy`
  (remove `npx prisma db push` and `node seed.js`)
- **`backend/Dockerfile` CMD →** `CMD ["sh", "-c", "npx prisma migrate deploy && node index.js"]`
- **Add env var declarations** to `render.yaml` for secrets (`sync: false`): `JWT_SECRET`, `DATABASE_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `FAST2SMS_API_KEY`, `AI_API_KEY`, `CORS_ORIGIN`
- **Done when:** fresh deploy boots, migrates, and serves `/api/health` green

### 4. Fix dead sidebar links in RetailerLayout
- **File:** `src/components/layout/RetailerLayout.jsx` (~lines 23–24)
- **Broken:** `/retailer/offers` and `/retailer/notifications` — no routes exist in `src/App.jsx` (both land on 404)
- **Fix:**
  - Notifications → point to existing notifications UI (reuse `src/pages/Notifications.jsx` logic / `/api/notifications` endpoint, role RETAILER)
  - Offers & Discounts → either remove the link now (build later, see Tier 3) or build a minimal page using existing `customPrice` discount fields
- **Done when:** every sidebar link on every layout resolves to a real page

### 5. Add missing Earnings link in DeliveryLayout
- **File:** `src/components/layout/DeliveryLayout.jsx` (~lines 7–8)
- **Problem:** `/delivery/earnings` page exists (`src/pages/delivery/DeliveryEarnings.jsx`) but is not in the sidebar
- **Fix:** add `{ to: '/delivery/earnings', label: 'Earnings', icon: IndianRupee }` to the nav array
- **Done when:** rider can reach Earnings from the sidebar

### 6. Replace hardcoded names in portal layouts
- **Files:**
  - `src/components/layout/AdminLayout.jsx:29` — `adminName = 'System Admin'`
  - `src/components/layout/DeliveryLayout.jsx:15-16` — `driverName = 'John Doe'`, `status = 'Online'`
  - `src/components/layout/RetailerLayout.jsx:31-32` — `storeName = 'Royal Spirits'`, `ownerName = 'Rajesh Kumar'`
- **Fix:** read from `useAuthStore` (`user.name`, `user.ownedShops[0].name` for retailers); rider online status from rider profile / delivery store
- **Done when:** each logged-in user sees their own name/shop in the sidebar

### 7. Paste environment variables into deploy dashboards (config, not code)
- **Backend (Render dashboard):** copy from `backend/.env` → `JWT_SECRET`, `DATABASE_URL` (Neon), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `FAST2SMS_API_KEY`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`, `DRY_DAYS`, `FAST2SMS_ROUTE`
- **Frontend (Vercel dashboard):** `VITE_API_URL=https://<backend>/api`, `VITE_BACKEND_URL=https://<backend>`
- **After frontend deploy:** set `CORS_ORIGIN=https://<frontend-domain>` in Render, redeploy backend
- **Never commit:** real `.env` files to git (already covered by `.gitignore`)
- **Done when:** production site loads products, login works, no CORS errors in browser console

### 8. Razorpay webhook registration (config, after backend is public)
- **Where:** Razorpay Dashboard → Settings → Webhooks
- **URL:** `https://<your-backend>/api/payment/webhook`
- **Secret:** value of `RAZORPAY_WEBHOOK_SECRET` from `backend/.env`
- **Events:** `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`
- **Note:** Razorpay cannot reach `localhost` — for local testing use ngrok (`ngrok http 5000`)
- **Done when:** a test payment triggers the webhook and server log shows `[Webhook] payment.captured: order ... → PAID`

### 9. Production smoke test
- Place a real small test order on the production URLs (test-mode Razorpay card `4111 1111 1111 1111`): customer order → retailer pack → rider OTP delivery → admin metrics update
- Verify on mobile viewport; check `/api/health` shows `payments: razorpay-live`, `webhook: configured`

---

## 🟡 TIER 2 — FIX IN WEEK 1 AFTER LAUNCH

### 10. Forgot-password / password-reset flow
- **Problem:** No reset flow exists. A user who forgets their password cannot recover except via OTP login.
- **Fix:** `POST /api/auth/reset-password` — verify OTP (reuse OTP store) → set new scrypt hash → "Forgot password" link on all login pages
- **Files:** `backend/index.js`, `src/pages/auth/Login.jsx`, `src/pages/retailer/RetailerLogin.jsx`, `src/pages/delivery/DeliveryLogin.jsx`, `src/pages/admin/AdminLogin.jsx`

### 11. Wire real KYC document/face capture in Register
- **Problem:** `src/pages/auth/Register.jsx` ID/face modals are timed animations with local flags; they never call the backend. `POST /api/kyc/verify-document` exists but is unused by the UI.
- **Fix:** capture via `navigator.getUserMedia` (live selfie) + ID photo upload → POST base64 images + document number/DOB to `/api/kyc/verify-document`; only set `govtIdVerified/faceMatchVerified` on server success
- **Note:** backend face check is currently a local heuristic (`backend/services/kycEngine.js` `verifyFaceBiometrics`, provider: `local-heuristic`)

### 12. Persist OTPs beyond process memory
- **Files:** `backend/index.js` — login OTP `otpStore` Map; doorstep OTP `orderOtpStore` Map
- **Problem:** Lost on server restart/redeploy; breaks with multiple backend instances. (Doorstep OTP is also SMS-delivered, so impact is mainly UI display + pending logins.)
- **Fix:** move login OTPs to a DB table (phone, otpHash, expiresAt, attempts) or Redis; same for order OTP display recovery

### 13. Admin-initiated Razorpay refunds
- **Problem:** Webhook *receives* refund events, but no API *initiates* a refund.
- **Fix:** `POST /api/admin/orders/:id/refund { amount? }` (ADMIN only) → Razorpay `POST /v1/payments/:payment_id/refund` → record + notify customer

### 14. Structured logging + error tracking
- **Problem:** `console.log` everywhere; frontend errors invisible in production.
- **Fix:** backend `pino` (JSON logs), frontend + backend Sentry free tier (`@sentry/node`, `@sentry/react`) with `VITE_SENTRY_DSN` / `SENTRY_DSN`

### 15. End-to-end tests
- **Have:** unit tests — backend 15 (`backend/tests/`), frontend 4 (`tests/`), all passing
- **Add:** one Playwright/Cypress smoke flow: login → add to cart → checkout → retailer pack → rider delivery → admin dashboard

### 16. Password policy + account hygiene
- Enforce stronger password rules on register (currently min 8 chars only)
- Add login-attempt lockout beyond rate limiting (optional)
- Decide retention: prune `ExciseAuditLog`/notifications per WB excise record rules

---

## 🟢 TIER 3 — POST-LAUNCH POLISH (not launch blockers)

| # | Item | Notes |
|---|---|---|
| 17 | Real face-matching provider | Swap heuristic in `kycEngine.verifyFaceBiometrics` for AWS Rekognition / Face++ (same endpoint contract) |
| 18 | DigiLocker integration | Currently document-number validation only (`validateAadhaar` Verhoeff, DL format) |
| 19 | Google Maps integration | Tracking map is simulated UI; Socket.IO GPS stream itself is real. Needs `VITE_GOOGLE_MAPS_API_KEY` |
| 20 | Push notifications (FCM) | Currently SMS (Fast2SMS) + in-app notifications + Socket.IO realtime |
| 21 | Offers/coupons module | Needs schema (Coupon model) + retailer management UI |
| 22 | Redis backing | Only required when scaling beyond 1 backend instance: rate limiter, Socket.IO adapter, OTP store |
| 23 | Email notifications | Order receipts / password reset email (needs SMTP provider key, e.g. Resend/SendGrid) |
| 24 | PWA install support | Manifest + service worker; currently basic meta tags only |
| 25 | i18n | English only today |
| 26 | Database backups | Enable Neon PITR / schedule `pg_dump` — dashboard toggle, not code |
| 27 | Uptime monitoring | Free: UptimeRobot pinging `/api/health` every 5 min |

---

## ✅ Already Deployment-Ready (do not redo)

- Real JWT auth + scrypt passwords + role guards on every route (`backend/services/security.js`, `src/components/common/ProtectedRoute.jsx`)
- Razorpay live REST orders + signature verification + webhook processing (events update orders)
- Fast2SMS OTP delivery · Groq/LLM sommelier with local-AI fallback
- AI engine: recommendations, semantic search, demand forecast (`backend/services/aiEngine.js`)
- Compliance enforced: 21+ KYC gate, shop hours, dry days, geofence, stock transactions, server-side MRP pricing
- Excise hologram + audit log per order
- `GET /api/health` (payments/webhook/ai status), SPA rewrites (`vercel.json`), Dockerfile (needs Tier 1 #3 tweak)
- Frontend: `npm run build` passes · ESLint 0 problems · backend lint clean

---

## 🚀 Exact Deploy Sequence

```
TIER 1 CODE (#1–#6)  →  Neon DB created
→ prisma migrate dev (creates migrations/) → seed locally against Neon → verify
→ Deploy backend (Render): paste env vars (#7), buildCommand/Dockerfile fixed (#3)
→ Deploy frontend (Vercel): set VITE_API_URL / VITE_BACKEND_URL
→ Set CORS_ORIGIN in Render → redeploy backend
→ Razorpay dashboard: register webhook (#8)
→ Production smoke test (#9)
→ THEN launch
```

## Key Reminders

- `backend/.env` stays **local only** — production values live in Render/Vercel dashboards
- `DISABLE_TIME_CHECKS=false` must stay in production (true is for tests only)
- Rotate `JWT_SECRET` and demo passwords if this repo was ever shared publicly
- Shop trading hours 10:00 AM–8:00 PM are enforced by design — orders outside hours get a clear error
