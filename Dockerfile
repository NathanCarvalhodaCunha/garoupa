FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# O endereço público entra na imagem de compartilhamento, que é montada aqui.
ARG APP_URL
ENV APP_URL=$APP_URL GAROUPA_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build
# O comando de nova senha num arquivo só, já que a imagem final não leva os scripts.
RUN npx esbuild scripts/senha.ts --bundle --platform=node --outfile=senha.cjs \
      --external:pg-native --external:@electric-sql/pglite

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 \
    COMANDO_SENHA="docker compose exec app node senha.cjs voce@exemplo.com"
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/senha.cjs ./
# Sem DATABASE_URL, o banco embutido fica aqui. Monte um volume para não perder os dados.
RUN mkdir -p .data && chown node:node .data
USER node
EXPOSE 3000
HEALTHCHECK --start-period=30s --interval=30s --timeout=5s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/saude').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
