-- Dia do vencimento do cartão (o sync lê do banco a cada vez). Com ele, o texto "Fatura que vence em … (aberta/fechada)"
-- de cada mês se calcula na hora, em vez de ficar preso ao que dizia o arquivo importado.
alter table public.contas
  add column dia_vencimento smallint check (dia_vencimento between 1 and 31);
