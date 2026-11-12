-- Sobra: tabelas do app + segurança (docs/SPEC.md, seções "Banco de dados" e "Segurança dos dados")
--
-- Modelo de segurança:
--   1. Colunas sensíveis guardam texto CIFRADO pelo app (AES-256-GCM, lib/crypto.ts).
--      A chave fica só no servidor (DATA_ENCRYPTION_KEY); o banco nunca vê o texto puro.
--   2. A API pública do Supabase (chaves anon/authenticated/service_role) não acessa nenhuma tabela.
--      Só o servidor do Next acessa, pelo usuário de banco sobra_app (DATABASE_URL).
--   3. Só e-mails da tabela emails_autorizados conseguem criar conta (gancho before_user_created).
--
-- Colunas *_cifrado / cifradas: formato "v1.<iv>.<dados>.<tag>" (base64url).
-- Colunas *_hash: HMAC-SHA256 (chave derivada da mesma DATA_ENCRYPTION_KEY), para buscar/deduplicar sem revelar.

create table categorias (
  id serial primary key,
  nome text not null unique,                  -- rótulo genérico (Moradia, Mercado…), em claro
  cor text not null,                          -- hex, ex.: #C8452A
  tipo text not null check (tipo in ('fixo','variavel','receita')),
  orcamento_cifrado text,                     -- centavos, cifrado; null = sem orçamento
  ordem integer not null default 0
);

create table contas (
  id serial primary key,
  nome text not null,                         -- ex.: Nubank cartão
  tipo text not null check (tipo in ('cartao','conta'))
);

create table importacoes (
  id serial primary key,
  arquivo_cifrado text not null,              -- nome do arquivo, cifrado
  conta_id integer not null references contas(id),
  formato text not null check (formato in ('csv','ofx')),
  linhas_lidas integer not null,
  linhas_novas integer not null,
  fatura_aberta boolean not null default false,
  criado_em timestamptz not null default now()
);

create table transacoes (
  id serial primary key,
  data date not null,                         -- em claro: filtrar por mês no banco
  descricao_original_cifrada text not null,
  descricao_cifrada text not null,            -- normalizada, cifrada
  valor_cifrado text not null,                -- centavos (negativo = gasto), cifrado
  conta_id integer not null references contas(id),
  categoria_id integer references categorias(id),
  origem_categoria text not null check (origem_categoria in ('regra','ia','manual')),
  confianca_ia real,                          -- 0 a 1, só quando origem = 'ia'
  precisa_revisao boolean not null default false,  -- confiança < 0.7
  ignorar_no_total boolean not null default false, -- fatura, transferência
  importacao_id integer references importacoes(id), -- null = lançado na mão
  hash text not null unique,                  -- HMAC(data|descricao_original|valor|conta): evita duplicar
  criado_em timestamptz not null default now()
);
create index transacoes_data_idx on transacoes (data);

create table regras (
  id serial primary key,
  padrao_cifrado text not null,               -- trecho em MAIÚSCULAS, ex.: IFOOD, cifrado
  padrao_hash text not null unique,           -- HMAC do padrão: impede regra repetida
  categoria_id integer not null references categorias(id),
  criado_em timestamptz not null default now()
);

create table analises (
  id serial primary key,
  mes char(7) not null unique,                -- AAAA-MM
  resumo_cifrado text not null,               -- JSON do resumo, cifrado
  texto_ia_cifrado text not null,
  provisorio boolean not null default false,
  criado_em timestamptz not null default now()
);

create table configuracoes (
  chave text primary key,                     -- meses_reserva, reserva_atual_centavos
  valor_cifrado text                          -- cifrado; null = ainda não definido
);

-- Quem pode entrar. Gerenciada só pelo SQL Editor do Supabase (nenhuma API escreve aqui).
create table emails_autorizados (
  email text primary key check (email = lower(email)),
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Fechar a API pública: RLS ligado e NENHUMA política; sem permissões para os papéis da API.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['categorias','contas','importacoes','transacoes','regras','analises','configuracoes','emails_autorizados'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated, service_role', t);
  end loop;
end $$;

revoke usage, select, update on all sequences in schema public from anon, authenticated, service_role;

-- Tabelas futuras em public também nascem fechadas para a API.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Usuário de banco do app. A senha NÃO fica aqui: é definida fora do repositório
-- (local: scripts/db-local.mjs; produção: docs/DEPLOY.md).
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'sobra_app') then
    create role sobra_app nologin noinherit nocreatedb nocreaterole;
  end if;
end $$;

grant usage on schema public to sobra_app;
grant select, insert, update, delete on
  public.categorias, public.contas, public.importacoes, public.transacoes,
  public.regras, public.analises, public.configuracoes
to sobra_app;
grant select on public.emails_autorizados to sobra_app;  -- só lê: confere quem pode entrar
grant usage, select on all sequences in schema public to sobra_app;

-- RLS forçado vale também para o sobra_app: política que libera só ele.
do $$
declare t text;
begin
  foreach t in array array['categorias','contas','importacoes','transacoes','regras','analises','configuracoes'] loop
    execute format('create policy "so_app" on public.%I for all to sobra_app using (true) with check (true)', t);
  end loop;
end $$;
create policy "so_app_le" on public.emails_autorizados for select to sobra_app using (true);

-- ---------------------------------------------------------------------------
-- 3. Gancho do Supabase Auth: recusa criar conta para e-mail fora da lista.
-- ---------------------------------------------------------------------------
create or replace function public.hook_antes_de_criar_usuario(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  email_novo text := lower(coalesce(event->'user'->>'email', ''));
begin
  if exists (select 1 from public.emails_autorizados where email = email_novo) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'E-mail sem acesso ao Sobra.')
  );
end;
$$;

revoke all on function public.hook_antes_de_criar_usuario(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hook_antes_de_criar_usuario(jsonb) to supabase_auth_admin;
