import { normalizarDescricao } from "@/lib/parse/normalize";
import { descricaoCurta } from "@/lib/padrao";

/**
 * O que pode sair do servidor para a IA (decidido com o usuário na Parte 4):
 * - NUNCA: Pix/transferências entre pessoas (nome, CPF, banco, agência, conta), e-mail, ids.
 * - Pode: descrição de estabelecimento normalizada (ex.: "IFOOD - NUPAY", "POSTO SHELL") e totais agregados.
 */

const TRANSFERENCIA = /^(TRANSFERENCIA|TRANSF\b|PIX\b|TED\b|DOC\b|PAGTO PIX\b|PAGAMENTO PIX\b|ENVIO PIX\b)/;

/** Transferência entre pessoas (ou para a própria conta): não vai para a IA. */
export function ehTransferencia(descricaoOriginal: string): boolean {
  return TRANSFERENCIA.test(normalizarDescricao(descricaoOriginal));
}

/** Descrição que pode ir para a IA, ou null quando não pode sair do servidor. */
export function descricaoParaIA(descricaoOriginal: string): string | null {
  if (ehTransferencia(descricaoOriginal)) return null;
  // "Compra no débito - MERCEARIA X" → "MERCEARIA X"; números longos (ids/códigos) saem na normalização.
  const curta = descricaoCurta(descricaoOriginal).replace(/^Débito · /, "");
  const d = normalizarDescricao(curta)
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "") // CPF que escapou
    .replace(/\s+/g, " ")
    .trim();
  return d.length >= 2 ? d.slice(0, 80) : null;
}

/** Para textos de resumo (anomalias, recorrentes): transferência vira "Pix para pessoa". */
export function rotuloParaIA(descricaoOriginal: string): string {
  return descricaoParaIA(descricaoOriginal) ?? "Pix/transferência para pessoa";
}
