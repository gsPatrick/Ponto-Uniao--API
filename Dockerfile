# ---------- Dependências ----------
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- Execução ----------
FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3333 \
    TZ=America/Sao_Paulo \
    ARQUIVOS_PASTA=/dados/arquivos

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node . .
RUN mkdir -p /dados/arquivos && chown -R node:node /dados

USER node
EXPOSE 3333

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# Atualiza o banco, cria o primeiro dono se não houver ninguém na equipe, e só então abre a API. O exec entrega o sinal de parada ao Node, que fecha as conexões antes de sair.
CMD ["sh", "-c", "node scripts/migrate.js && node scripts/primeiro-dono.js && exec node app.js"]
