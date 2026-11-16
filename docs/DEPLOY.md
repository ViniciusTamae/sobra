# Deploy do Sobra (Vercel + Supabase)

Passo a passo para colocar o Sobra no ar. Faça na ordem. Nenhum segredo vai para o repositório: senhas e chaves ficam só no painel da Vercel, no seu gerenciador de senhas e no `.env.local`.

## 0. Antes de tudo: proteger as contas

Quem entra na Vercel tem a chave de criptografia; quem entra no Supabase tem o banco. Ligue a **verificação em duas etapas (2FA)** em: GitHub, Vercel, Supabase e na conta Google que você usa para entrar.

## 1. Chave de criptografia

```bash
npm run gerar-chave
```

Guarde o resultado **no seu gerenciador de senhas** (Bitwarden, 1Password…) com o nome "Sobra — DATA_ENCRYPTION_KEY". Ela vai para a Vercel no passo 5.

> **Sem essa chave os dados não podem ser lidos por ninguém, nem por você.** Não perca e não troque depois de importar dados (trocar exige recifrar tudo).

## 2. Supabase (projeto na nuvem)

1. Crie o projeto em supabase.com (região São Paulo, `sa-east-1`). Guarde a senha do banco no gerenciador.
2. Aplique a migration e o seed:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push --include-seed
   ```
3. No **SQL Editor** do Supabase, rode (troque os valores):
   ```sql
   -- senha do usuário do app: gere uma longa e guarde no gerenciador
   alter role sobra_app with login password '<senha-longa-do-sobra_app>';

   -- quem pode entrar (só você)
   insert into public.emails_autorizados (email) values ('<seu-email@gmail.com>');
   ```
4. **Gancho de cadastro:** em **Authentication → Hooks → Before User Created**, escolha *Postgres function* `public.hook_antes_de_criar_usuario` e ative. Assim nenhum outro e-mail consegue criar conta, nem chamando a API do Supabase direto.
5. **Data API:** em **Project Settings → Data API**, desligue o acesso (ou deixe `public` fora dos "Exposed schemas"). As tabelas já negam acesso às chaves do Supabase, então isso é só uma camada a mais.
6. Em **Project Settings → API**, copie a Project URL e a chave `anon`/publishable (passo 5). A chave `service_role` **não** é usada pelo Sobra.
7. Em **Connect → Connection string → Transaction pooler** (porta 6543), copie a URL e troque o usuário por `sobra_app.<ref-do-projeto>` e a senha pela do passo 3:
   ```
   postgresql://sobra_app.<ref>:<senha>@aws-0-sa-east-1.pooler.supabase.com:6543/postgres
   ```

## 3. Login com Google

1. No Google Cloud Console: **APIs e serviços → Credenciais → Criar ID do cliente OAuth** (tipo "Aplicativo da Web").
2. Em "URIs de redirecionamento autorizados", coloque `https://<ref-do-projeto>.supabase.co/auth/v1/callback`.
3. No Supabase: **Authentication → Sign In / Providers → Google**. Ative e cole o Client ID e o Client Secret.

## 4. E-mail com código e URLs de retorno

**Authentication → Emails → Templates → Magic Link:** assunto `Seu código do Sobra` e cole o conteúdo de `supabase/templates/magic_link.html`. O template precisa ter `{{ .Token }}`, senão o e-mail não traz o código.

**Authentication → URL Configuration:**

- **Site URL:** `https://<seu-app>.vercel.app`
- **Redirect URLs:**
  - `https://<seu-app>.vercel.app/auth/callback`
  - `https://*-<seu-usuario>.vercel.app/auth/callback` (previews dos pull requests)
  - `http://localhost:3000/auth/callback` (desenvolvimento)

## 4b. IA (Cloudflare Workers AI), opcional

Sem isso o Sobra funciona normalmente: os gastos que as regras não pegam ficam "sem categoria" e a dica do mês é a do próprio app.

1. Crie uma conta em cloudflare.com (o plano grátis tem cota diária de IA).
2. **Account ID:** no painel, em *Workers & Pages* (lado direito) → copie.
3. **Token:** *My Profile → API Tokens → Create Token → Custom token*, permissões **Workers AI – Read** e **Workers AI – Edit**. Guarde no gerenciador de senhas.
4. Cadastre na Vercel (Sensitive) e no `.env.local`: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` e, se quiser trocar o modelo, `AI_MODEL` (padrão `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, que acertou bem mais que o 8B nos testes).

O que vai para a IA: descrições de estabelecimentos (ex.: "IFOOD - NUPAY") e o resumo do mês já calculado. **Nunca** vão Pix/transferências para pessoas (nome, CPF, banco, conta) nem o seu e-mail.

## 4c. Sincronização automática (Meu Pluggy), opcional

Sem isso o import de arquivo continua sendo o caminho. Com isso, os gastos entram sozinhos todo dia.

1. Crie a conta em **meu.pluggy.ai** e conecte o Nubank (Open Finance). A autorização vale **1 ano**; o painel de Ajustes avisa 15 dias antes de vencer.
2. Entre em **dashboard.pluggy.ai** com a mesma conta. Em *Customization → Connectors* confira que o conector **MeuPluggy** está ligado.
3. *Applications* → a sua aplicação → **Demo → Connect Account** → escolha **MeuPluggy** (não o Nubank) e entre com a conta do Meu Pluggy.
4. Em *Connected Items*, clique no item e copie o **id** → `PLUGGY_ITEM_ID`. Cada banco do Meu Pluggy vira um item: para vários bancos, repita o passo 3 e junte os ids com vírgula (`PLUGGY_ITEM_ID=id-do-nubank,id-do-itau`). Cada banco ganha a própria conta no app; Pix entre contas suas (mesmo CPF) não conta como gasto nem entrada. Na lista de *Applications* copie o **Client ID**; o **Client Secret** aparece uma vez só (se perder, gere outro).
5. Gere o segredo do cron: `openssl rand -hex 32` → `CRON_SECRET`.
6. Cadastre as quatro no `.env.local` e na Vercel (*Sensitive*). Para testar local: Ajustes → **Sincronizar agora**.

Como funciona: a Vercel chama `GET /api/sync` todo dia às 06:00 (horário de Brasília; `vercel.json`) com `Authorization: Bearer <CRON_SECRET>`. A rota lê os últimos 30 dias do cartão e da conta e passa pelo mesmo pipeline do import (cifra, deduplica, regras, IA). A mesma compra vinda do arquivo e do Pluggy não duplica (mesmo valor e data a até 1 dia). O Meu Pluggy atualiza do banco a cada 24 h por conta própria, então um gasto pode levar até um dia a mais para aparecer.

Segurança: o Pluggy tem acesso **só de leitura** às contas conectadas. Dá para revogar a qualquer momento no app do Nubank (Open Finance) ou no meu.pluggy.ai. Nenhum id do Pluggy fica em claro no banco; a tabela `sincronizacoes` guarda só datas, contagens e códigos de erro.

Quando a autorização vencer: Ajustes mostra "Reconecte". Renove em meu.pluggy.ai, repita o passo 3 e, se o id do item mudar, atualize `PLUGGY_ITEM_ID`.

## 5. Vercel

1. Em vercel.com → **Add New → Project**, importe o repositório `sobra` do GitHub. O framework é detectado (Next.js).
2. Em **Settings → Environment Variables**, cadastre para **Production** (e **Preview**, se for usar):

   | Variável | Valor | Marcar como *Sensitive* |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL | não |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave anon/publishable | não |
   | `DATABASE_URL` | URL do pooler com `sobra_app` (passo 2.7) | **sim** |
   | `DATA_ENCRYPTION_KEY` | a chave do passo 1 | **sim** |
   | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | passo 4b (opcional) | **sim** (o token) |
   | `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_ITEM_ID`, `CRON_SECRET` | passo 4c (opcional) | **sim** |

3. Node.js: o `package.json` pede Node 24 (`engines`).
4. Faça o deploy e abra `https://<seu-app>.vercel.app`: deve ir direto para `/entrar`.

## 6. Conferir (o "Pronto quando" da Parte 1)

- [ ] CI verde no GitHub (aba Actions).
- [ ] Seu e-mail entra (código por e-mail ou Google); outro e-mail não recebe código.
- [ ] Sem sessão, qualquer página volta para `/entrar` e `https://<seu-app>.vercel.app/api/qualquer-coisa` responde 401.
- [ ] A chave pública não lê nada: `curl "https://<ref>.supabase.co/rest/v1/transacoes" -H "apikey: <anon>"` responde erro (permission denied ou 404).
- [ ] Login funcionando no celular.
- [ ] Depois de importar algo (Parte 2): no Table Editor do Supabase, as colunas `*_cifrado` aparecem como `v1.…` ilegível.

## Local

`npm run docker` sobe tudo (Supabase local nas portas 554xx, para não colidir com outros projetos). O código de login chega no Mailpit, em http://localhost:55424. A chave local é gerada sozinha e é diferente da de produção.

## E-mail em produção

O e-mail padrão do Supabase só entrega para membros do time do projeto e tem limite baixo por hora, então o Google é o login principal. Se precisar de mais, configure um SMTP próprio (ex.: Resend) em **Authentication → Emails → SMTP Settings**, sem mudar código.
