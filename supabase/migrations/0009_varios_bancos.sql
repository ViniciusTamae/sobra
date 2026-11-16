-- Vários bancos (Nubank, Itaú…): cada conta/cartão sabe de que banco é e a qual conta do Pluggy corresponde.
-- pluggy_hash = HMAC do id da conta no Pluggy (lib/crypto.ts): o id nunca fica em claro.
alter table public.contas
  add column banco text,
  add column pluggy_hash text unique,
  -- Conta corrente: o histórico inteiro que o Pluggy tem já foi buscado (os próximos syncs leem só 30 dias).
  add column historico_completo boolean not null default false;

update public.contas set banco = 'Nubank' where nome like 'Nubank%';

-- Transferência entre contas suas (ex.: Pix do Nubank para o Itaú): fica fora dos totais (ignorar_no_total)
-- e o extrato mostra "entre suas contas". Vem do Pluggy: mesmo CPF de quem paga e de quem recebe
-- (o CPF não é gravado; só este sim/não).
alter table public.transacoes add column entre_contas boolean not null default false;
