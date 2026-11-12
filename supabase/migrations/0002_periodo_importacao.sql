-- Período coberto por cada importação (primeira e última data do arquivo).
-- Serve para saber se um mês ainda depende de uma fatura aberta ("provisório"):
-- vale a importação de cartão mais recente que cobre o mês.
-- Datas em claro, como transacoes.data (necessário para filtrar por mês).
alter table public.importacoes
  add column periodo_inicio date,
  add column periodo_fim date;
