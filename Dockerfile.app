# Só o servidor, para usar com um banco separado (veja docker-compose.yml).
FROM node:22-bookworm-slim
WORKDIR /app
ENV TZ=America/Sao_Paulo HOST=0.0.0.0
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
USER node
CMD ["sh", "-c", "node scripts/setup-db.js && exec node src/server.js"]
