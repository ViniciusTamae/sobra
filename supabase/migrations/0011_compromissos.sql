-- Parcelas futuras do cartão que o banco já informa (Pluggy): ainda não são gasto (não entram em transacoes),
-- mas mostram quanto das próximas faturas já está comprometido. Trocadas inteiras a cada sync do cartão.
create table public.compromissos (
  id serial primary key,
  conta_id integer not null references public.contas(id),
  data date not null,
  mes_referencia char(7) not null check (mes_referencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  descricao_cifrada text not null,
  valor_cifrado text not null
);
create index compromissos_mes_idx on public.compromissos (mes_referencia);

alter table public.compromissos enable row level security;
alter table public.compromissos force row level security;
revoke all on table public.compromissos from anon, authenticated, service_role;
revoke all on sequence public.compromissos_id_seq from anon, authenticated, service_role;
grant select, insert, update, delete on public.compromissos to sobra_app;
grant usage, select on sequence public.compromissos_id_seq to sobra_app;
create policy "so_app" on public.compromissos for all to sobra_app using (true) with check (true);
