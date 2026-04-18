# syntax=docker/dockerfile:1.6

FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache wget

# ---------- dev ----------
FROM base AS dev
ENV NODE_ENV=development
COPY package.json ./
RUN npm install
COPY src ./src
COPY tests ./tests
EXPOSE 3001
CMD ["npx", "nodemon", "--watch", "src", "--ext", "js,json", "src/index.js"]

# ---------- build (prod deps only) ----------
FROM base AS build
ENV NODE_ENV=production
COPY package.json ./
RUN npm install --omit=dev
COPY src ./src

# ---------- prod ----------
FROM node:20-alpine AS prod
WORKDIR /app
RUN apk add --no-cache wget && adduser -D -u 10001 acr
ENV NODE_ENV=production
ENV PORT=3001
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src ./src
COPY package.json ./
USER acr
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --retries=5 \
  CMD wget -qO- http://localhost:3001/api/health || exit 1
CMD ["node", "src/index.js"]
