FROM oven/bun:1.4.3-alpine AS base
WORKDIR /app

COPY package.json bun.lock ./
COPY app/package.json app/package.json
COPY shared/package.json shared/package.json
COPY extension/package.json extension/package.json
COPY management-agent/package.json management-agent/package.json
COPY tokens/package.json tokens/package.json

RUN bun install --frozen-lockfile --production

COPY shared ./shared
COPY server ./server

ENV NODE_ENV=production
ENV PHANTASY_MULTI_USER=true
ENV HOST=0.0.0.0
ENV PORT=3001

EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3001/ready || exit 1

CMD ["bun", "server/index.ts"]
