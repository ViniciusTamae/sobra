-- Mês em que cada transação conta nos totais (AAAA-MM).
-- Cartão: mês do VENCIMENTO da fatura (é quando o dinheiro sai da conta).
-- Conta, dinheiro e cartão sem vencimento conhecido: mês da própria data.
-- A data real da compra continua em transacoes.data (lista, busca, maiores gastos).
alter table public.transacoes add column mes_referencia char(7);
update public.transacoes set mes_referencia = to_char(data, 'YYYY-MM');
alter table public.transacoes alter column mes_referencia set not null;
alter table public.transacoes add constraint transacoes_mes_referencia_formato check (mes_referencia ~ '^\d{4}-(0[1-9]|1[0-2])$');
create index transacoes_mes_referencia_idx on public.transacoes (mes_referencia);

-- Vencimento da fatura importada (quando dá para saber, ex.: pelo nome Nubank_2026-12-06.csv).
alter table public.importacoes add column vencimento date;
