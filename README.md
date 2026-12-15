# 🍸 Sip & Savor — AI-Powered Hyperlocal Alcohol E-Commerce

A full-stack portfolio prototype for an alcohol retail experience, with customer,
retailer, rider, and admin portals, login/register, Razorpay checkout, and an AI
sommelier. The public deployment is demo-only: use Razorpay test credentials and
do not accept or fulfill real alcohol orders.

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
- **Database**: PostgreSQL locally and in production (`DATABASE_URL`); the Prisma
  schema and checked-in migration both use PostgreSQL.
- **AI**: built-in explainable engine (recommendations, semantic search,
  sommelier chat, demand forecast). Set `AI_API_KEY` (+ optional `AI_BASE_URL` /
  `AI_MODEL`) for an OpenAI-compatible LLM sommelier grounded in the live catalog
- **Payments**: Razorpay order creation + HMAC signature/webhook verification.
  The production demo requires test keys; live keys require separate merchant
  activation and business setup. Fake payment simulation is limited to local dev.
- **SMS**: Fast2SMS when `FAST2SMS_API_KEY` is set; console simulator in dev

## Quick start

```bash
# Start PostgreSQL and create the app database first:
# createdb -U postgres sipandsavor

# Backend (terminal 1, PowerShell)
cd backend
Copy-Item .env.example .env # set DATABASE_URL, DIRECT_URL + JWT_SECRET
npm install
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run dev                 # http://localhost:5000

# Frontend (terminal 2, repo root)
Copy-Item .env.example .env # optional; defaults to localhost:5000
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

## Demo limitations

- Registration checks the entered date of birth, but does not verify a real
  identity document. The ID and face scan screens are demonstrations; face
  comparison is a local heuristic, not a real biometric service.
- The seeded catalog and shops are sample data, not licensed merchants or live stock.
- Do not use this prototype to transact or deliver alcohol. Real operation needs
  applicable retail and home-delivery permissions, verified sellers, approved
  age/identity checks, and review of current state rules by qualified counsel.
- The demo deployment displays a banner and uses Razorpay test mode.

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

1. Postgres: set `DATABASE_URL` and run `prisma migrate deploy` (schema provider is already PostgreSQL)
2. Set strong `JWT_SECRET`, `CORS_ORIGIN`, live `RAZORPAY_*` + webhook secret
3. Configure `FAST2SMS_API_KEY` and (optionally) `AI_API_KEY`
4. Deploy backend (Render/Railway/EC2 — see `render.yaml`) and frontend (Vercel — see `vercel.json`), set `VITE_API_URL` / `VITE_BACKEND_URL`

Licensed under the [MIT License](LICENSE).
