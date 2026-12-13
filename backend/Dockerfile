FROM node:20-alpine

# Prisma engines on Alpine need OpenSSL
RUN apk add --no-cache openssl

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY prisma ./prisma
COPY . .

RUN npx prisma generate && rm -rf node_modules/.cache/prisma

EXPOSE 5000

# Apply Postgres migrations, then start. Seeding is a manual one-off:
#   docker compose exec backend sh -c 'NODE_ENV=production ADMIN_PASSWORD=... npm run seed'
CMD ["sh", "-c", "npx prisma migrate deploy && node index.js"]
