# Build from the repository root: docker build -f apps/api/Dockerfile -t medscan-api .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
ENV PRISMA_HIDE_UPDATE_MESSAGE=1 TURBO_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @medscan/api... build
# Production-only dependencies and the built API in /out
RUN pnpm --filter @medscan/api deploy --prod --legacy --ignore-scripts /out

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3333 HOST=0.0.0.0
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
USER node
EXPOSE 3333
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
CMD ["node", "dist/server.js"]
