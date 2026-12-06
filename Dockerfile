# NOT BUILT OR RUN YET (no Docker on the machine this was written on). Review before use.
# Node 22.13 or newer is needed because node:sqlite is only unflagged from 22.13.
FROM node:22.13.0-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
ENV PGK_HOST=0.0.0.0 PGK_PORT=8787 PGK_SQLITE_FILE=/app/data/ingato.db
EXPOSE 8787
VOLUME /app/data
CMD ["node", "server/server.mjs"]
