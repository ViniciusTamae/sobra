/**
 * Limpeza determinística: valores, datas e descrições.
 * Dinheiro nunca passa por float: o texto vira centavos inteiros direto.
 */

/**
 * Converte valores de extrato em centavos inteiros.
 * Aceita "1.234,56", "- 3.120,45", "78,90", "-123.45", "4500", "R$ 12,30", "(12,30)".
 */
export function paraCentavos(bruto: string): number {
  let s = bruto.trim().replace(/^R\$\s*/i, "").replace(/\s+/g, "");
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negativo = !negativo;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) throw new Error(`Valor inválido: "${bruto}"`);

  // O último separador com 1 ou 2 dígitos depois é o decimal; os outros são milhar.
  const m = s.match(/^(.*?)[.,](\d{1,2})$/);
  let inteiro: string;
  let decimal: string;
  if (m) {
    inteiro = m[1];
    decimal = m[2].padEnd(2, "0");
  } else {
    inteiro = s;
    decimal = "00";
  }
  inteiro = inteiro.replace(/[.,]/g, "");
  if (!/^\d*$/.test(inteiro)) throw new Error(`Valor inválido: "${bruto}"`);

  const centavos = Number(inteiro || "0") * 100 + Number(decimal);
  if (!Number.isSafeInteger(centavos)) throw new Error(`Valor fora do limite: "${bruto}"`);
  return negativo ? -centavos : centavos;
}

/** Aceita AAAA-MM-DD, DD/MM/AAAA e AAAAMMDD (OFX, com ou sem hora). Devolve AAAA-MM-DD. */
export function paraData(bruta: string): string {
  const s = bruta.trim();
  let a: string, m: string, d: string;
  let r: RegExpMatchArray | null;
  if ((r = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) [, a, m, d] = r;
  else if ((r = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) [, d, m, a] = r;
  else if ((r = s.match(/^(\d{4})(\d{2})(\d{2})/))) [, a, m, d] = r;
  else throw new Error(`Data inválida: "${bruta}"`);

  const data = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)));
  if (data.getUTCFullYear() !== Number(a) || data.getUTCMonth() !== Number(m) - 1 || data.getUTCDate() !== Number(d)) {
    throw new Error(`Data inválida: "${bruta}"`);
  }
  return `${a}-${m}-${d}`;
}

/**
 * Movimentos entre a sua conta e os seus investimentos (Nubank: "Aplicação RDB", "Resgate RDB", caixinhas).
 * Não são gasto nem renda: o dinheiro só muda de lugar. Ficam guardados, mas fora dos totais.
 */
export function ehMovimentoInvestimento(descricao: string): boolean {
  const d = normalizarDescricao(descricao);
  return (
    /^(APLICACAO|RESGATE)( |$)/.test(d) ||
    /\b(RDB|CDB|LCI|LCA|CAIXINHA)\b/.test(d) && /\b(APLICACAO|RESGATE|GUARDADO|RESGATADO|DEPOSITO)\b/.test(d) ||
    /^DINHEIRO (GUARDADO|RESGATADO)\b/.test(d)
  );
}

/**
 * Descrição normalizada: maiúsculas, sem acento, sem "*", sem códigos longos e sem a parcela.
 * É com ela que as regras comparam ("IFOOD - NUPAY" contém "IFOOD").
 */
export function normalizarDescricao(original: string): string {
  return original
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/\s*-?\s*PARCELA\s+\d+\s*\/\s*\d+\s*$/, "")
    .replace(/\*/g, " ")
    .replace(/\b(?=[A-Z0-9]*\d)[A-Z0-9]{8,}\b/g, " ") // códigos/ids com dígitos (ex.: 4F8A9C21B3)
    .replace(/[^\p{L}\p{N}&./\- ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
