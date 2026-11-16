-- Saldo de cada conta corrente como o banco informa (Pluggy `balance`), gravado a cada sincronização.
-- Cifrado como os outros valores (lib/crypto.ts, contexto "contas.saldo"); saldo_em = quando o banco foi lido.
alter table public.contas
  add column saldo_cifrado text,
  add column saldo_em timestamptz;
