# syntax=docker/dockerfile:1.6

FROM node:20-alpine AS base
WORKDIR /app

# ---------- dev ----------
FROM base AS dev
ENV NODE_ENV=development
COPY package.json ./
RUN npm install
COPY index.html vite.config.js tailwind.config.js postcss.config.js vitest.config.js ./
COPY src ./src
COPY tests ./tests
EXPOSE 5173
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "5173"]

# ---------- build ----------
FROM base AS build
ENV NODE_ENV=production
COPY package.json ./
RUN npm install
COPY index.html vite.config.js tailwind.config.js postcss.config.js ./
COPY src ./src
RUN npm run build

# ---------- prod ----------
FROM nginx:alpine AS prod
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
