# Sobra

App pessoal de controle de gastos com IA. Especificação em [docs/SPEC.md](docs/SPEC.md); deploy em [docs/DEPLOY.md](docs/DEPLOY.md).

## Rodar local (Docker)

Precisa só de Docker e Node (qualquer versão, só para o CLI do Supabase).

```bash
npm install        # primeira vez
npm run docker     # sobe Supabase local + app com hot reload
```

| O quê | Onde |
|---|---|
| App | http://localhost:3000 |
| E-mails (link de login) | http://localhost:55424 |
| Banco (Supabase Studio) | http://localhost:55423 |

Na primeira vez o script pergunta o e-mail autorizado e cria o `.env.local`.
Parar: `Ctrl+C` e `docker compose down` (app) / `npx supabase stop` (banco).

Build de produção em Docker, para conferir antes do deploy: `npm run docker:prod` → http://localhost:3001.

> Linux: o container usa a rede do host. No Mac/Windows, rode sem Docker (`nvm use && npm run dev`).

## Testes

`npm run check` (tipos, lint e unitários) · `npm run test:cov` (com cobertura) · `npm run test:int` · `npm run test:e2e` · `npm run ci` (tudo). Node 24 (`nvm use`). Os testes usam um banco separado (`sobra_teste`) e nunca mexem nos seus dados locais.
