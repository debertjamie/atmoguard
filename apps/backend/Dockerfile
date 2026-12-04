# Build context: root repo (monorepo npm workspaces).
FROM node:25-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=@atmoguard/backend --workspace=@atmoguard/shared
COPY packages/shared ./packages/shared
COPY apps/backend ./apps/backend
RUN npm run build --workspace=@atmoguard/shared \
 && npm run build --workspace=@atmoguard/backend \
 && npm ci --workspace=@atmoguard/backend --workspace=@atmoguard/shared --omit=dev

FROM node:25-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=5000
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /repo/node_modules ./node_modules
COPY --from=build --chown=app:app /repo/apps/backend/package.json ./apps/backend/package.json
COPY --from=build --chown=app:app /repo/apps/backend/dist ./apps/backend/dist
COPY --from=build --chown=app:app /repo/packages/shared/package.json ./packages/shared/package.json
COPY --from=build --chown=app:app /repo/packages/shared/dist ./packages/shared/dist
USER app
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:5000/api/health || exit 1
CMD ["node", "apps/backend/dist/index.js"]
