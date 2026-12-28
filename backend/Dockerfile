# PixelMatch API. Node 22+ is required (file-type, firebase-admin and
# google-auth-library declare engines >=22).
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# .dockerignore keeps node_modules, .env, uploads and tests out of the image.
COPY --chown=node:node . .
RUN mkdir -p public/uploads && chown -R node:node public

ENV PORT=5000
ENV NODE_ENV=production

USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/health >/dev/null || exit 1

CMD ["node", "server.js"]
