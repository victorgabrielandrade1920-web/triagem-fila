# Imagem da demonstração online (MySQL + Node juntos). Para rodar no seu computador,
# siga o README: este arquivo não é necessário.
FROM node:22-bookworm-slim AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM mysql:8.0
COPY --from=dependencias /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=dependencias /app/node_modules ./node_modules
COPY . .

# Cria o banco vazio já na imagem, para a demonstração acordar mais rápido.
# A senha vazia é aceitável porque o MySQL só escuta dentro do contêiner.
RUN mkdir /demo && chown mysql:mysql /demo \
 && mysqld --no-defaults --initialize-insecure --user=mysql --datadir=/demo --innodb-redo-log-capacity=16M

ENV MODO_DEMO=1 HOST=0.0.0.0 TZ=America/Sao_Paulo \
    DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_NAME=triagem
USER mysql
ENTRYPOINT ["node", "--max-old-space-size=96", "demo/iniciar.js"]
