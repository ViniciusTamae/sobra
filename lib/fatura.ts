/**
 * Fatura do cartão de um mês (o mês em que ela vence), para o texto de Gastos:
 * "Fatura que vence em 06/12 (aberta, fecha em 29/11) · compras de …".
 * Calculada na hora com a data de hoje, para mudar sozinha quando a fatura fecha. Puro: tests/fatura.test.ts.
 */
import { dataNoMes, diasAntes, DIAS_FECHAMENTO } from "@/lib/pluggy-mapa";

export type Fatura = { vencimento: string; fechamento: string; aberta: boolean };

/**
 * `doArquivo`: vencimento lido da fatura importada (exato, inclusive quando cai em outro dia);
 * `dia`: dia do vencimento que o banco informa no sync; `doSync`: vencimento de uma sincronização antiga.
 */
export function faturaCalculada(
  fontes: { doArquivo: string | null; dia: number | null; doSync: string | null },
  mes: string,
  hoje: string,
): Fatura | null {
  const vencimento =
    fontes.doArquivo ?? (fontes.dia ? dataNoMes(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), fontes.dia) : fontes.doSync);
  if (!vencimento) return null;
  const fechamento = diasAntes(vencimento, DIAS_FECHAMENTO);
  return { vencimento, fechamento, aberta: hoje < fechamento };
}
