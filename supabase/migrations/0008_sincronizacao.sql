-- Parte 6: sincronização automática (Meu Pluggy → /api/sync).
-- Importações vindas do sync ganham o formato 'pluggy' (assim o app sabe de onde veio cada linha).
alter table public.importacoes drop constraint if exists importacoes_formato_check;
alter table public.importacoes add constraint importacoes_formato_check check (formato in ('csv', 'ofx', 'pluggy'));

-- Uma linha por execução do sync (cron ou "Sincronizar agora"). Só datas, contagens e códigos:
-- nenhum valor, descrição ou id do banco/Pluggy fica aqui.
create table public.sincronizacoes (
  id serial primary key,
  iniciado_em timestamptz not null default now(),
  origem text not null check (origem in ('cron', 'manual')),
  situacao text not null check (situacao in ('ok', 'erro', 'reconectar', 'desligada')),
  inseridas integer not null default 0,
  removidas integer not null default 0,
  -- Código curto do erro (ex.: USER_AUTHORIZATION_EXPIRED, http_500), nunca a mensagem crua.
  erro text,
  -- Quando o Meu Pluggy buscou no banco pela última vez e quando o consentimento vence.
  atualizado_no_banco_em timestamptz,
  consentimento_ate timestamptz
);
create index sincronizacoes_iniciado_idx on public.sincronizacoes (iniciado_em desc);

alter table public.sincronizacoes enable row level security;
alter table public.sincronizacoes force row level security;
revoke all on table public.sincronizacoes from anon, authenticated, service_role;
revoke all on sequence public.sincronizacoes_id_seq from anon, authenticated, service_role;

grant select, insert, update, delete on public.sincronizacoes to sobra_app;
grant usage, select on sequence public.sincronizacoes_id_seq to sobra_app;
create policy "so_app" on public.sincronizacoes for all to sobra_app using (true) with check (true);
