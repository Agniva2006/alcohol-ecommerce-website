# 🍸 Sip & Savor — AI-Powered Hyperlocal Alcohol E-Commerce

A full-stack, excise-compliant D2C alcohol delivery platform connecting licensed
West Bengal FL OFF shops with verified 21+ customers, with an **AI sommelier**,
AI recommendations, and AI demand forecasting built in.

## Portals

| Portal | URL | Role |
|---|---|---|
| Customer storefront | `/`, `/search`, `/ai-sommelier`, `/checkout` | CUSTOMER |
| Retailer terminal | `/retailer/*` | RETAILER |
| Rider radar | `/delivery/*` | RIDER |
| Admin HQ | `/admin/*` | ADMIN |

All protected routes are role-guarded; the API enforces the same roles server-side.

## Stack

- **Frontend**: React 19, Vite 8, Tailwind 3, Zustand, Axios, Socket.IO client
- **Backend**: Node 18+, Express 5, Prisma 5, Socket.IO — zero-auth-dependency
  security built on Node `crypto` (HS256 JWT + scrypt password hashing)
- **Database**: SQLite locally (`DATABASE_URL`); switch `prisma/schema.prisma`
  provider to `postgresql` + run `prisma migrate deploy` for production Postgres
- **AI**: built-in explainable engine (recommendations, semantic search,
  sommelier chat, demand forecast). Set `AI_API_KEY` (+ optional `AI_BASE_URL` /
  `AI_MODEL`) for an OpenAI-compatible LLM sommelier grounded in the live catalog
- **Payments**: real Razorpay REST orders + HMAC signature/webhook verification
  when `RAZORPAY_KEY_ID/SECRET` are set; clearly-labelled simulator otherwise
- **SMS**: Fast2SMS when `FAST2SMS_API_KEY` is set; console simulator in dev

## Quick start

```bash
# Backend (terminal 1)
cd backend
cp .env.example .env        # set JWT_SECRET + DATABASE_URL
npm install
npx prisma generate
npx prisma db push
npm run seed
npm run dev                 # http://localhost:5000

# Frontend (terminal 2, repo root)
cp .env.example .env        # optional; defaults to localhost:5000
npm install
npm run dev                 # http://localhost:5173
```

## Demo accounts (seeded)

| Portal | Login | Phone / Email | Password |
|---|---|---|---|
| Customer | `/auth/login` (OTP) or password | 9876543210 | `Customer@123` |
| Retailer | `/retailer/login` | 9832100000 | `Retailer@123` |
| Rider | `/delivery/login` | 9832145678 | `Rider@123` |
| Admin | `/admin/login` | admin@sipandsavor.in | `Admin@123` |

OTP login sends a real SMS when Fast2SMS is configured; in dev the OTP is
printed to the backend console and returned as `devOtp`.

## Compliance enforced in code

- 21+ KYC required before ordering (Govt ID checksum + DOB + face-check pipeline)
- Shop open/closed + trading-hours gate, state dry-day block (`DRY_DAYS`, `DRY_WEEKDAYS`)
- Geofenced delivery radius per shop, stock checked & decremented in a transaction
- Excise MRP pricing with tax breakdown, hologram serial + audit log per order
- Per-order doorstep OTP (SHA-256 stored, SMS-delivered), rider-only verification
- Rate limiting, security headers, CORS allow-list, role-based ownership checks

## API highlights

`POST /api/ai/sommelier` · `GET /api/ai/recommendations` ·
`GET /api/retailer/analytics` (with AI forecast) · `GET /api/admin/reports` ·
`POST /api/payment/webhook` · full CRUD for addresses, reviews, wishlist, notifications

## Quality

```bash
npm test        # frontend unit tests (node:test)
npm run lint    # ESLint
npm run build   # production build

cd backend
npm test        # backend unit tests (security, AI, tax/KYC/geo engines)
npm run lint    # syntax check for every backend file
```

## Production checklist

1. Postgres: change provider in `backend/prisma/schema.prisma`, set `DATABASE_URL`, `prisma migrate deploy`
2. Set strong `JWT_SECRET`, `CORS_ORIGIN`, live `RAZORPAY_*` + webhook secret
3. Configure `FAST2SMS_API_KEY` and (optionally) `AI_API_KEY`
4. Deploy backend (Render/Railway/EC2 — see `render.yaml`) and frontend (Vercel — see `vercel.json`), set `VITE_API_URL` / `VITE_BACKEND_URL`

Licensed under the [MIT License](LICENSE).
