import "server-only";
import { db } from "@/lib/db";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { mesAnterior, resumoDoMes, type ResumoMes } from "@/lib/metrics";
import { listarMeses } from "@/lib/transacoes";

/** Meses de histórico usados nas comparações (reserva, anomalias, recorrentes). */
const HISTORICO_MESES = 6;

export type ResumoTela = ResumoMes & { provisorio: boolean; mesesReserva: number };

/**
 * O mês é provisório quando a importação de cartão mais recente que cobre o mês veio de uma fatura aberta.
 * "Cobre o mês": a fatura vence nele; sem vencimento conhecido, o período das compras passa pelo mês
 * (importações antigas sem período usam as datas das próprias transações).
 */
async function mesProvisorio(mes: string): Promise<boolean> {
  const inicio = `${mes}-01`;
  const [r] = await db()<{ fatura_aberta: boolean }[]>`
    with periodos as (
      select i.id, i.fatura_aberta, i.criado_em, i.vencimento,
             coalesce(i.periodo_inicio, (select min(t.data) from transacoes t where t.importacao_id = i.id)) as ini,
             coalesce(i.periodo_fim,    (select max(t.data) from transacoes t where t.importacao_id = i.id)) as fim
        from importacoes i join contas c on c.id = i.conta_id
       where c.tipo = 'cartao')
    select fatura_aberta from periodos
     where (vencimento is not null and to_char(vencimento, 'YYYY-MM') = ${mes})
        or (vencimento is null and ini <= (${inicio}::date + interval '1 month' - interval '1 day') and fim >= ${inicio}::date)
     order by criado_em desc limit 1`;
  return r?.fatura_aberta ?? false;
}

export async function resumoParaTela(mes: string): Promise<ResumoTela> {
  const [transacoes, cfg, provisorio] = await Promise.all([
    listarMeses(mesAnterior(mes, HISTORICO_MESES), mes),
    lerConfiguracoes(),
    mesProvisorio(mes),
  ]);
  return { ...resumoDoMes(transacoes, mes, cfg), provisorio, mesesReserva: cfg.mesesReserva };
}
