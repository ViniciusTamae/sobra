# Deploy do Sobra (Vercel + Supabase)

Passo a passo para colocar a Parte 1 no ar. Faça na ordem. Nada aqui vai para o repositório além deste arquivo: chaves só no painel da Vercel e no `.env.local`.

## 1. Supabase (projeto na nuvem)

1. Crie o projeto em supabase.com (região São Paulo, `sa-east-1`). Guarde a senha do banco.
2. Ligue o repositório ao projeto e aplique a migration e o seed:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push --include-seed
   ```
3. Em **Project Settings → API**, copie:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - chave `anon` / publishable → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - chave `service_role` / secret → `SUPABASE_SERVICE_ROLE_KEY` (**nunca** com prefixo `NEXT_PUBLIC_`)

## 2. Login com Google

1. No Google Cloud Console: **APIs e serviços → Credenciais → Criar ID do cliente OAuth** (tipo "Aplicativo da Web").
2. Em "URIs de redirecionamento autorizados", coloque `https://<ref-do-projeto>.supabase.co/auth/v1/callback`.
3. No Supabase: **Authentication → Sign In / Providers → Google**. Ative e cole o Client ID e o Client Secret.

## 3. URLs de retorno no Supabase

Em **Authentication → URL Configuration**:

- **Site URL:** `https://<seu-app>.vercel.app`
- **Redirect URLs:**
  - `https://<seu-app>.vercel.app/auth/callback`
  - `https://*-<seu-usuario>.vercel.app/auth/callback` (previews dos pull requests)
  - `http://localhost:3000/auth/callback` (desenvolvimento)

## 3b. E-mail com código

O login por e-mail manda um **código de 6 números** (e um link, de reserva). No Supabase local isso vem de `supabase/templates/magic_link.html`. Na nuvem:

**Authentication → Emails → Templates → Magic Link**: assunto `Seu código do Sobra` e cole o conteúdo de `supabase/templates/magic_link.html`. O template precisa ter `{{ .Token }}`, senão o e-mail não traz o código.

## 4. Vercel

1. Em vercel.com → **Add New → Project**, importe o repositório `sobra` do GitHub. O framework é detectado (Next.js).
2. Em **Settings → Environment Variables**, cadastre para **Production** e **Preview**:

   | Variável | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL do passo 1 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave anon/publishable |
   | `SUPABASE_SERVICE_ROLE_KEY` | chave service_role/secret (marque como *Sensitive*) |
   | `ALLOWED_EMAILS` | seu e-mail (vários separados por vírgula) |

3. Node.js: o `package.json` pede Node 24 (`engines`), e a Vercel usa essa versão.
4. Faça o deploy e abra `https://<seu-app>.vercel.app`: deve ir direto para `/entrar`.

## 5. Primeiro login e fechar o cadastro

1. Entre com o Google (ou link por e-mail) usando o e-mail de `ALLOWED_EMAILS`.
2. Depois do primeiro login, no Supabase: **Authentication → Sign In / Providers → desligue "Allow new users to sign up"**.

   Isso é importante. O RLS libera os dados para qualquer usuário autenticado (SPEC: "Banco de dados") e o `ALLOWED_EMAILS` só vale dentro do app. Com o cadastro aberto, alguém poderia criar conta direto na API do Supabase e ler o banco pela chave pública.

## 6. Conferir (o "Pronto quando" da Parte 1)

- [ ] CI verde no GitHub (aba Actions).
- [ ] 7 tabelas com RLS ligado (Supabase → Table Editor, cadeado em cada tabela).
- [ ] Seu e-mail entra; outro e-mail é recusado.
- [ ] Sem sessão, qualquer página volta para `/entrar` e `https://<seu-app>.vercel.app/api/qualquer-coisa` responde 401.
- [ ] Login funcionando no celular (abra o link do e-mail no mesmo aparelho em que pediu).

## E-mail do link mágico

- **Local:** o Supabase local (`npx supabase start`) entrega no Mailpit em http://localhost:55424. Neste projeto as portas são 554xx para não colidir com outros projetos Supabase locais.
- **Produção:** o e-mail padrão do Supabase só entrega para membros do time do projeto e tem limite baixo por hora, então o Google é o login principal. Se precisar de mais, configure um SMTP próprio (ex.: Resend) em **Authentication → Emails → SMTP Settings**, sem mudar código.
