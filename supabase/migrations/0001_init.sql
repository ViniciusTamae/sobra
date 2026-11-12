-- Sobra: tabelas do app + RLS (docs/SPEC.md, seção "Banco de dados")

create table categorias (
  id serial primary key,
  nome text not null unique,
  cor text not null,                          -- hex, ex.: #C8452A
  tipo text not null check (tipo in ('fixo','variavel','receita')),
  orcamento_mensal_centavos integer,          -- null = sem orçamento
  ordem integer not null default 0
);

create table contas (
  id serial primary key,
  nome text not null,                         -- ex.: Nubank cartão
  tipo text not null check (tipo in ('cartao','conta'))
);

create table importacoes (
  id serial primary key,
  arquivo text not null,
  conta_id integer not null references contas(id),
  formato text not null check (formato in ('csv','ofx')),
  linhas_lidas integer not null,
  linhas_novas integer not null,
  fatura_aberta boolean not null default false,
  criado_em timestamptz not null default now()
);

create table transacoes (
  id serial primary key,
  data date not null,
  descricao_original text not null,
  descricao text not null,                    -- normalizada
  valor_centavos integer not null,            -- negativo = gasto
  conta_id integer not null references contas(id),
  categoria_id integer references categorias(id),
  origem_categoria text not null check (origem_categoria in ('regra','ia','manual')),
  confianca_ia real,                          -- 0 a 1, só quando origem = 'ia'
  precisa_revisao boolean not null default false,  -- confiança < 0.7
  ignorar_no_total boolean not null default false, -- fatura, transferência
  importacao_id integer references importacoes(id), -- null = lançado na mão
  hash text not null unique,
  criado_em timestamptz not null default now()
);
create index transacoes_data_idx on transacoes (data);

create table regras (
  id serial primary key,
  padrao text not null unique,                -- trecho em MAIÚSCULAS, ex.: IFOOD
  categoria_id integer not null references categorias(id),
  criado_em timestamptz not null default now()
);

create table analises (
  id serial primary key,
  mes char(7) not null unique,                -- AAAA-MM
  resumo_json jsonb not null,
  texto_ia text not null,
  provisorio boolean not null default false,
  criado_em timestamptz not null default now()
);

create table configuracoes (
  chave text primary key,                     -- meses_reserva, reserva_atual_centavos
  valor text not null
);

-- RLS: só usuário logado lê e escreve; ALLOWED_EMAILS no proxy é a segunda barreira.
do $$
declare t text;
begin
  foreach t in array array['categorias','contas','importacoes','transacoes','regras','analises','configuracoes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "so_logado" on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
