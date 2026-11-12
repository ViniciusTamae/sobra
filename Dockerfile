# Sobra em Docker. Dois alvos:
#   dev  → `docker compose up` (hot reload, código montado do seu computador)
#   prod → imagem enxuta com o build de produção (`next start` via standalone)

FROM node:24-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependências (camada em cache enquanto o package-lock.json não muda)
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---------- desenvolvimento ----------
FROM base AS dev
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ---------- produção ----------
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# As variáveis NEXT_PUBLIC_* entram no JavaScript do navegador na hora do build.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
RUN npm run build

FROM base AS prod
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
# Segredos (SUPABASE_SERVICE_ROLE_KEY, ALLOWED_EMAILS) só em tempo de execução: docker run --env-file .env.local
CMD ["node", "server.js"]
