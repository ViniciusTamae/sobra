import "server-only";
import { db } from "@/lib/db";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { mesAnterior, resumoDoMes, totaisDoMes, type ResumoMes } from "@/lib/metrics";
import { listarMeses } from "@/lib/transacoes";
import { hojeSP } from "@/lib/format";
import { faturaCalculada, type Fatura } from "@/lib/fatura";

/** Meses de histórico usados nas comparações (reserva, anomalias, recorrentes). */
const HISTORICO_MESES = 6;

export type PontoHistorico = { mes: string; sobrouCentavos: number; temDados: boolean };
export type ResumoTela = ResumoMes & {
  provisorio: boolean;
  mesesReserva: number;
  historico: PontoHistorico[];
  /** Reserva automática: data do ponto de partida e quanto aplicações/resgates mudaram desde então. */
  reservaBaseData: string | null;
  movimentoReservaCentavos: number;
};

/**
 * O mês é provisório quando a importação de cartão mais recente que cobre o mês veio de uma fatura aberta.
 * "Cobre o mês": a fatura vence nele; sem vencimento conhecido, o período das compras passa pelo mês
 * (importações antigas sem período usam as datas das próprias transações).
 */
export async function mesProvisorio(mes: string): Promise<boolean> {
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
  // "Quanto sobrou por mês": os 6 meses até o selecionado, do mais antigo ao mais novo.
  const historico = Array.from({ length: 6 }, (_, i) => mesAnterior(mes, 5 - i)).map((m) => ({
    mes: m,
    sobrouCentavos: totaisDoMes(transacoes, m).sobrouCentavos,
    temDados: transacoes.some((t) => t.mes === m),
  }));
  return {
    ...resumoDoMes(transacoes, mes, cfg),
    provisorio,
    mesesReserva: cfg.mesesReserva,
    historico,
    reservaBaseData: cfg.reservaBaseData,
    movimentoReservaCentavos: cfg.movimentoReservaCentavos,
  };
}

export type FaturaDoMes = Fatura | null;

/**
 * Fatura do cartão que vence no mês: o vencimento da fatura importada; sem ela, o dia do vencimento que o
 * sync leu do banco. Aberta ou fechada pela data de hoje (lib/fatura.ts), então o texto se atualiza sozinho.
 */
export async function faturaDoMes(mes: string, hoje: string = hojeSP()): Promise<FaturaDoMes> {
  const [r] = await db()<{ do_arquivo: string | null; dia: number | null; do_sync: string | null }[]>`
    select
      (select to_char(i.vencimento, 'YYYY-MM-DD') from importacoes i join contas c on c.id = i.conta_id
        where c.tipo = 'cartao' and i.formato <> 'pluggy' and to_char(i.vencimento, 'YYYY-MM') = ${mes}
        order by i.criado_em desc limit 1) as do_arquivo,
      (select dia_vencimento from contas where tipo = 'cartao' and dia_vencimento is not null
        order by (banco = 'Nubank') desc nulls last, id limit 1) as dia,
      (select to_char(i.vencimento, 'YYYY-MM-DD') from importacoes i join contas c on c.id = i.conta_id
        where c.tipo = 'cartao' and i.formato = 'pluggy' and to_char(i.vencimento, 'YYYY-MM') = ${mes}
        order by i.criado_em desc limit 1) as do_sync`;
  return faturaCalculada({ doArquivo: r.do_arquivo, dia: r.dia, doSync: r.do_sync }, mes, hoje);
}
