# Deploy as a portfolio demo

This repository is configured for a public demo only. Production startup requires
`DEMO_MODE=true` and Razorpay test keys. It refuses live-payment configuration
because registration accepts a self-entered date of birth and the ID/face checks
are simulations. Do not use this deployment to accept or fulfill alcohol orders.

## 1. Push the reviewed source

Commit and push the project to the GitHub production branch. Keep all `.env` files
out of Git. The Render and Vercel services must deploy this commit, not an older
GitHub version.

## 2. Create the backend and database

Create a PostgreSQL database with a provider that gives a TLS connection string,
then create the Render Blueprint from `render.yaml`. Set these Render secrets:

- `DATABASE_URL`: Neon pooled PostgreSQL URL (hostname includes `-pooler`)
- `DIRECT_URL`: Neon direct PostgreSQL URL (disable pooling in Neon Connect; include TLS)
- `JWT_SECRET`: a random value of at least 32 characters
- `CORS_ORIGIN`: the exact HTTPS Vercel site origin, with no trailing slash
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`: Razorpay **test** credentials
- `RAZORPAY_WEBHOOK_SECRET`: a new random webhook secret
- `ADMIN_PASSWORD`: a unique strong password for the one-time production seed
- `AI_API_KEY`: optional; use the existing provider key only in Render

Keep `NODE_ENV=production`, `DEMO_MODE=true`, and `SEED_DEMO=false`. Do not add
Fast2SMS credentials unless that provider is set up for this account; without
them password login and registration work, while phone OTP returns unavailable.
Never paste secrets into Vercel or frontend variables.

Prisma Client uses `DATABASE_URL` for app queries, while `DIRECT_URL` is used by
Prisma migrations. For local PostgreSQL, both can point to the same database.
Render runs the checked-in PostgreSQL migration during the build and checks
`/api/health`, which reports unhealthy if PostgreSQL is unreachable. After the
first successful deploy, run `npm run seed` once from the Render shell to load
sample catalog/shop data and provision the admin from the `ADMIN_*` variables.
The production seed guard does not create the documented demo-password users.

## 3. Deploy the frontend

Import the same GitHub repository into Vercel with the repository root as the
project root, build command `npm run build`, and output directory `dist`. Set:

- `VITE_API_URL=https://sip-and-savor-backend.onrender.com/api`
- `VITE_BACKEND_URL=https://sip-and-savor-backend.onrender.com`
- `VITE_DEMO_MODE=true`

Use the actual Render service URL if its name or region gives a different URL.
Set the exact Vercel HTTPS origin as Render's `CORS_ORIGIN`, then redeploy Render.
Vite embeds these values at build time, so redeploy Vercel after changing them.

## 4. Payment and smoke checks

Register a Razorpay **test-mode** webhook at
`https://<render-service>/api/payment/webhook` with the same
`RAZORPAY_WEBHOOK_SECRET`; subscribe to `payment.captured`, `payment.failed`,
`order.paid`, `refund.created`, and `refund.processed`. Set the banner env above,
then verify:

1. `https://<render-service>/api/health` reports `status: ok`, `database: connected`,
   `payments: razorpay-test`, and `demoMode: true`.
2. The Vercel site displays the portfolio-demo notice.
3. Register/login with a new account, browse seeded products, and complete a
   Razorpay test checkout. Confirm the order changes to paid only after provider
   verification. Do not use a live card or live API keys.

## Still required for real commerce

This demo is not production-ready for alcohol commerce. Obtain and confirm the
required retail and home-delivery permissions for each operating area, implement
real identity/age verification and delivery handoff controls, configure a real
SMS provider, and complete Razorpay merchant approval for the business category.
Then commission a compliance and security review and replace the demo-only
production guard after those controls exist. West Bengal's Excise Directorate
identifies the licenses it administers and its eRetail service for packaged
liquor home delivery: [license categories](https://excise.wb.gov.in/FAQ/Portal_New_category_licen.aspx),
[eRetail](https://excise.wb.gov.in/eretail/Page/eRetail_Login.aspx).
