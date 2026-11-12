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

/** Sugere o trecho para "Usar sempre para …": a descrição normalizada sem prefixos genéricos. */
export function sugerirPadrao(descricao: string): string {
  let s = normalizarDescricao(descricao);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const p of PREFIXOS) {
      if (s.startsWith(p) && s.length > p.length) {
        s = s.slice(p.length).replace(/^[\s-]+/, "");
        mudou = true;
      }
    }
  }
  return s.slice(0, 60).trim();
}

/** Valida e normaliza um padrão digitado. Precisa de pelo menos 3 caracteres úteis. */
export function normalizarPadrao(padrao: string): string | null {
  const p = normalizarDescricao(padrao);
  return p.replace(/[^A-Z0-9]/g, "").length >= 3 ? p : null;
}
