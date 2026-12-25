# The digest pins exactly the image that CI has tested. Raise it by hand for security updates of Node or Alpine.
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
ENV DATABASE_URL=postgresql://zeitlotse:build-only@127.0.0.1:5432/zeitlotse
ENV AUTH_SECRET=build-only-secret-not-for-runtime-use-0123456789
ENV BETTER_AUTH_URL=http://localhost:3180
ENV WEBAUTHN_RP_ID=localhost
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/database/migrations ./database/migrations
COPY --from=builder /app/scripts/migrate.mjs /app/scripts/start.mjs /app/scripts/start-settings.mjs ./scripts/
COPY --from=builder /app/node_modules/postgres ./node_modules/postgres
COPY --from=builder /app/LICENSE /app/THIRD_PARTY_NOTICES.md ./
RUN mkdir -p .next/cache update-bridge/request update-bridge/status && chown nextjs:nodejs .next/cache
USER nextjs
EXPOSE 3000
CMD ["node", "scripts/start.mjs"]
