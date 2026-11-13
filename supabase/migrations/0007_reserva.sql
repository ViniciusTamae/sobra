-- Reserva de emergência: onde está o dinheiro (aplicações) e o histórico de aportes/ajustes.
-- Nome, instituição e valores são cifrados pelo app (lib/crypto.ts); a soma acontece no servidor,
-- numa transação com a linha travada (lib/reserva-db.ts), porque o banco não enxerga os valores.
create table public.reserva_posicoes (
  id serial primary key,
  nome_cifrado text not null,
  instituicao_cifrada text,
  liquidez text not null check (liquidez in ('imediata', 'd1', 'd2_mais', 'conta_corrente')),
  status text not null check (status in ('aplicado', 'a_aplicar')),
  cor text not null default '#A39A8A' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  saldo_cifrado text not null,
  -- Aplicações/Resgates do extrato da conta caem nesta posição (no máximo uma), contados depois de extrato_desde.
  recebe_extrato boolean not null default false,
  extrato_desde date,
  ordem integer not null default 0,
  atualizado_em timestamptz not null default now()
);
create unique index reserva_posicoes_um_extrato on public.reserva_posicoes (recebe_extrato) where recebe_extrato;

create table public.reserva_movimentos (
  id serial primary key,
  posicao_id integer not null references public.reserva_posicoes (id) on delete cascade,
  data date not null,
  tipo text not null check (tipo in ('aporte', 'resgate', 'ajuste', 'transferencia')),
  valor_cifrado text not null, -- positivo entra, negativo sai
  criado_em timestamptz not null default now()
);
create index reserva_movimentos_posicao_idx on public.reserva_movimentos (posicao_id, data);

alter table public.reserva_posicoes enable row level security;
alter table public.reserva_posicoes force row level security;
alter table public.reserva_movimentos enable row level security;
alter table public.reserva_movimentos force row level security;
revoke all on table public.reserva_posicoes, public.reserva_movimentos from anon, authenticated, service_role;
revoke all on sequence public.reserva_posicoes_id_seq, public.reserva_movimentos_id_seq from anon, authenticated, service_role;

grant select, insert, update, delete on public.reserva_posicoes, public.reserva_movimentos to sobra_app;
grant usage, select on sequence public.reserva_posicoes_id_seq, public.reserva_movimentos_id_seq to sobra_app;
create policy "so_app" on public.reserva_posicoes for all to sobra_app using (true) with check (true);
create policy "so_app" on public.reserva_movimentos for all to sobra_app using (true) with check (true);
