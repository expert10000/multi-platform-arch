FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY packages/ ./packages/
COPY apps/ ./apps/
COPY contracts/ ./contracts/
COPY scripts/ ./scripts/
ENV PORT=3400 DZONE_HOST=0.0.0.0 DZONE_STORAGE_MODE=shared DZONE_SHARED_SQLITE_PATH=/data/platform.sqlite
USER node
EXPOSE 3400
CMD ["node", "apps/backends/node/src/index.js"]
