import type { TransacaoLida } from "./tipos";

/**
 * Chave de deduplicação de cada transação (o servidor transforma em HMAC antes de salvar).
 *
 * - Com id do banco (OFX/extrato da conta): conta + id.
 * - Sem id (fatura do cartão): conta + data + descrição original + valor + ordem entre linhas iguais.
 *   A ordem existe porque duas compras idênticas no mesmo dia (ex.: duas corridas de R$ 19,80)
 *   são gastos diferentes. Reimportar o mesmo período gera as mesmas chaves, então nada duplica.
 */
export function chavesDeduplicacao(transacoes: TransacaoLida[], contaId: number): string[] {
  const vistos = new Map<string, number>();
  return transacoes.map((t) => {
    if (t.idExterno) return `id|${contaId}|${t.idExterno}`;
    const base = `${contaId}|${t.data}|${t.descricaoOriginal.trim()}|${t.valorCentavos}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return `linha|${base}|${n}`;
  });
}
