#!/usr/bin/env bash
# Sobe tudo do Sobra local com um comando:
#   1. Supabase local (banco, login, Mailpit) — containers do CLI do Supabase
#   2. .env.local com as chaves locais (se ainda não existir)
#   3. o app em Docker com hot reload → http://localhost:3000
set -euo pipefail
cd "$(dirname "$0")/.."

echo "▸ Supabase local…"
npx --yes supabase start >/dev/null
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY|MAILPIT_URL)=')"

if [ ! -f .env.local ]; then
  read -rp "E-mail autorizado a entrar (ALLOWED_EMAILS): " EMAIL
  cat > .env.local <<EOF
NEXT_PUBLIC_SUPABASE_URL=$API_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY
ALLOWED_EMAILS=$EMAIL
EOF
  echo "▸ .env.local criado"
fi

echo ""
echo "  App:      http://localhost:3000"
echo "  E-mails:  $MAILPIT_URL   (o link de login chega aqui)"
echo "  Banco:    http://127.0.0.1:55423   (Supabase Studio)"
echo ""
exec docker compose up --build app
