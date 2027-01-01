# Anchorage web image, multi-stage:
#   stage 1 builds the React app with Node.js
#   stage 2 serves only the static files with unprivileged nginx (no Node.js,
#   no node_modules, not root)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
# Empty = same-origin /api calls, proxied by nginx to the backend Service
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31-alpine
# security fixes published after the base image was built
USER root
RUN apk upgrade --no-cache
USER 101
ARG APP_VERSION=1.0.1
LABEL org.opencontainers.image.title="anchorage-frontend" \
      org.opencontainers.image.source="https://github.com/SavageVoid/anchorage" \
      org.opencontainers.image.version=$APP_VERSION
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
