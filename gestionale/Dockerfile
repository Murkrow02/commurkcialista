FROM node:26 AS costruzione
WORKDIR /app/gestionale
COPY gestionale/package.json gestionale/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY gestionale ./
RUN npx tsc --noEmit && npm run build && npm prune --omit=dev

FROM node:26-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app/gestionale
COPY --from=costruzione /app/gestionale /app/gestionale
COPY sistema /app/sistema
ENV NODE_ENV=production ARCHIVIO=/archivio INDIRIZZO=0.0.0.0 PORTA=4170
USER node
EXPOSE 4170
CMD ["node", "server/main.ts"]
