#!/usr/bin/env bash
# Sobe tudo do Sobra local com um comando:
#   1. Supabase local (banco, login, Mailpit) — containers do CLI do Supabase
#   2. banco preparado: usuário sobra_app + seu e-mail em emails_autorizados
#   3. .env.local com as chaves locais e uma chave de criptografia nova (se ainda não existir)
#   4. o app em Docker com hot reload → http://localhost:3000
set -euo pipefail
cd "$(dirname "$0")/.."

echo "▸ Supabase local…"
npx --yes supabase start >/dev/null
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|MAILPIT_URL)=')"

if [ ! -f .env.local ] || ! grep -q '^DATA_ENCRYPTION_KEY=.' .env.local; then
  read -rp "Seu e-mail (único autorizado a entrar): " EMAIL
  DATABASE_URL=$(node scripts/db-local.mjs "$EMAIL")
  cat > .env.local <<ENV
NEXT_PUBLIC_SUPABASE_URL=$API_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY
DATABASE_URL=$DATABASE_URL
DATA_ENCRYPTION_KEY=$(node scripts/gerar-chave.mjs)
ENV
  echo "▸ .env.local criado (chave de criptografia local nova)"
else
  node scripts/db-local.mjs >/dev/null
fi

echo ""
echo "  App:      http://localhost:3000"
echo "  E-mails:  $MAILPIT_URL   (o código de login chega aqui)"
echo "  Banco:    http://127.0.0.1:55423   (Supabase Studio: dados aparecem cifrados)"
echo ""
exec docker compose up --build --renew-anon-volumes app   # renova node_modules do container quando as dependências mudam
