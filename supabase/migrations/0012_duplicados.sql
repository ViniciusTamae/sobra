-- Conferir duplicados.
-- duplicados_ignorados: "são gastos diferentes" — HMAC de conta|dia|valor|nome (nunca o texto); não pergunta de novo.
-- transacoes_apagadas: hash (o mesmo HMAC de transacoes.hash) das cópias apagadas ao resolver um duplicado,
-- para a próxima importação/sincronização não trazer a cópia de volta.
create table public.duplicados_ignorados (
  chave_hash text primary key,
  criado_em timestamptz not null default now()
);
create table public.transacoes_apagadas (
  hash text primary key,
  criado_em timestamptz not null default now()
);

alter table public.duplicados_ignorados enable row level security;
alter table public.duplicados_ignorados force row level security;
alter table public.transacoes_apagadas enable row level security;
alter table public.transacoes_apagadas force row level security;
revoke all on table public.duplicados_ignorados, public.transacoes_apagadas from anon, authenticated, service_role;
grant select, insert, update, delete on public.duplicados_ignorados, public.transacoes_apagadas to sobra_app;
create policy "so_app" on public.duplicados_ignorados for all to sobra_app using (true) with check (true);
create policy "so_app" on public.transacoes_apagadas for all to sobra_app using (true) with check (true);
