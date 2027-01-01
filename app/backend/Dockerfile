# Anchorage API image
#  - alpine base, production dependencies only, installed from the lockfile
#  - runs as the unprivileged "node" user (uid 1000)
#  - no configuration baked in: DATABASE_URL and PORT come from the environment
FROM node:22-alpine

ARG APP_VERSION=1.0.0
ENV NODE_ENV=production \
    APP_VERSION=$APP_VERSION

LABEL org.opencontainers.image.title="anchorage-backend" \
      org.opencontainers.image.source="https://github.com/SavageVoid/anchorage" \
      org.opencontainers.image.version=$APP_VERSION

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
