import { normalizarDescricao } from "@/lib/parse/normalize";

/**
 * Prefixos que não identificam o estabelecimento ("PAG*JOSEMARIA" → regra "JOSEMARIA").
 * Do mais longo para o mais curto.
 */
const PREFIXOS = [
  "TRANSFERENCIA ENVIADA PELO PIX -",
  "TRANSFERENCIA RECEBIDA PELO PIX -",
  "TRANSFERENCIA ENVIADA -",
  "TRANSFERENCIA RECEBIDA -",
  "COMPRA NO DEBITO -",
  "COMPRA NO DEBITO",
  "PIX ENVIADO",
  "PIX RECEBIDO",
  "PAGAMENTO DE BOLETO -",
  "PAG ",
  "PG ",
  "EC ",
  "MP ",
  "PIX ",
];

/** Prefixos de transferência: depois do nome vêm CPF/CNPJ, banco, agência e conta, que não servem para a regra. */
const PREFIXOS_TRANSFERENCIA = PREFIXOS.filter((p) => p.startsWith("TRANSFERENCIA") || p.startsWith("PIX"));

/**
 * Sugere o trecho para "Usar sempre para …": a descrição normalizada sem prefixos genéricos.
 * Em transferências (Pix), fica só o nome de quem recebeu ou enviou.
 */
export function sugerirPadrao(descricao: string): string {
  let s = normalizarDescricao(descricao);
  let transferencia = false;
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const p of PREFIXOS) {
      if (s.startsWith(p) && s.length > p.length) {
        if (PREFIXOS_TRANSFERENCIA.includes(p)) transferencia = true;
        s = s.slice(p.length).replace(/^[\s-]+/, "");
        mudou = true;
      }
    }
  }
  if (transferencia) s = s.split(" - ")[0];
  return s.slice(0, 60).trim();
}

/** Valida e normaliza um padrão digitado. Precisa de pelo menos 3 caracteres úteis. */
export function normalizarPadrao(padrao: string): string | null {
  const p = normalizarDescricao(padrao);
  return p.replace(/[^A-Z0-9]/g, "").length >= 3 ? p : null;
}

/**
 * Descrição curta para listas: o que identifica o gasto vem primeiro.
 *   "Transferência enviada pelo Pix - Fulano - •••.000.000-•• - BANCO …" → "Pix para Fulano"
 *   "Transferência recebida pelo Pix - Empresa - 00.000…"                → "Pix de Empresa"
 *   "Compra no débito - MERCEARIA EXEMPLO"                               → "Débito · MERCEARIA EXEMPLO"
 * A descrição original continua guardada e aparece nos detalhes.
 */
export function descricaoCurta(original: string): string {
  const s = original.trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^Transfer[êe]ncia enviada(?: pelo Pix)? - (.+?)(?: - |$)/i))) return `Pix para ${m[1].trim()}`;
  if ((m = s.match(/^Transfer[êe]ncia recebida(?: pelo Pix)? - (.+?)(?: - |$)/i))) return `Pix de ${m[1].trim()}`;
  if ((m = s.match(/^Compra no d[ée]bito - (.+)$/i))) return `Débito · ${m[1].trim()}`;
  return s;
}
