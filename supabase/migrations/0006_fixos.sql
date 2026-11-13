-- Gastos marcados como fixos pela descrição (ex.: conta de celular), mesmo em categoria variável.
-- O padrão é cifrado como nas regras; o hash impede marca repetida.
create table public.fixos (
  id serial primary key,
  padrao_cifrado text not null,
  padrao_hash text not null unique,
  criado_em timestamptz not null default now()
);

alter table public.fixos enable row level security;
alter table public.fixos force row level security;
revoke all on table public.fixos from anon, authenticated, service_role;
revoke all on sequence public.fixos_id_seq from anon, authenticated, service_role;

grant select, insert, update, delete on public.fixos to sobra_app;
grant usage, select on sequence public.fixos_id_seq to sobra_app;
create policy "so_app" on public.fixos for all to sobra_app using (true) with check (true);
