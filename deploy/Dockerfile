# Assemble: plain Node 22, no npm dependencies.
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=8080 TRUST_PROXY=1 RATE_LIMIT=30
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
