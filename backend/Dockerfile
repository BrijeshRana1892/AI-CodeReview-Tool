# syntax=docker/dockerfile:1.6
# Build from the repo root: docker build -f backend/Dockerfile --target prod .

FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/

# ---------- dev ----------
FROM base AS dev
ENV NODE_ENV=development
RUN npm ci -w backend
COPY backend backend
WORKDIR /app/backend
EXPOSE 3001
CMD ["npm", "run", "dev"]

# ---------- build (prod deps only) ----------
FROM base AS build
RUN npm ci -w backend --omit=dev
COPY backend/src backend/src
COPY backend/scripts backend/scripts

# ---------- prod ----------
FROM node:22-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production PORT=3001 SQLITE_PATH=/app/data/acr.sqlite
COPY --from=build /app ./
RUN adduser -D -u 10001 acr && mkdir -p data && chown acr data
USER acr
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "backend/src/index.js"]
