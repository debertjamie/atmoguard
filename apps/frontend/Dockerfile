# Build context: root repo (monorepo npm workspaces).
# Membutuhkan `output: "standalone"` di apps/frontend/next.config.mjs.
FROM node:24-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/frontend/package.json apps/frontend/
COPY apps/backend/package.json apps/backend/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@atmoguard/frontend --workspace=@atmoguard/shared

FROM node:24-alpine AS build
WORKDIR /repo
# NEXT_PUBLIC_* ditanam ke JavaScript saat build, jadi tidak bisa diisi saat container jalan.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
COPY --from=deps /repo/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY packages/shared ./packages/shared
COPY apps/frontend ./apps/frontend
RUN npm run build --workspace=@atmoguard/shared \
 && npm run build --workspace=@atmoguard/frontend

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /repo/apps/frontend/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/frontend/.next/static ./apps/frontend/.next/static
# Jika nanti ada folder public/ (ikon PWA, manifest), tambahkan:
# COPY --from=build --chown=app:app /repo/apps/frontend/public ./apps/frontend/public
USER app
EXPOSE 3000
CMD ["node", "apps/frontend/server.js"]
