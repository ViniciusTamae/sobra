import { ehMovimentoInvestimento, paraCentavos, paraData } from "./normalize";
import { ErroFormato, type ErroLinha, type TipoConta, type TransacaoLida } from "./tipos";

/**
 * OFX (1.x em SGML, sem tags de fechamento, ou 2.x em XML). Lê cada <STMTTRN>:
 *   <DTPOSTED>20261105000000[-3:BRT]  <TRNAMT>-78.90  <FITID>…  <MEMO>iFood - NuPay
 * Cartão (<CCSTMTRS>) ou conta (<STMTRS>); o sinal do OFX já é o do extrato (saída negativa).
 */

function campo(bloco: string, tag: string): string | undefined {
  const m = bloco.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"));
  return m?.[1].trim() || undefined;
}

function decodificar(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

const PAGAMENTO_FATURA = /PAGAMENTO (RECEBIDO|DE FATURA)/i;

export function pareceOfx(texto: string) {
  return /<OFX>/i.test(texto) || /^\s*OFXHEADER:/i.test(texto);
}

export function lerOfx(texto: string): { tipo: TipoConta; transacoes: TransacaoLida[]; erros: ErroLinha[] } {
  if (!pareceOfx(texto)) throw new ErroFormato("Este arquivo não parece um OFX.");
  const tipo: TipoConta = /<CCSTMTRS>/i.test(texto) ? "cartao" : "conta";

  const blocos = texto.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi) ?? [];
  const transacoes: TransacaoLida[] = [];
  const erros: ErroLinha[] = [];

  blocos.forEach((b, i) => {
    try {
      const descricao = decodificar(campo(b, "MEMO") ?? campo(b, "NAME") ?? "");
      if (!descricao) throw new Error("sem descrição");
      const id = campo(b, "FITID");
      transacoes.push({
        data: paraData(campo(b, "DTPOSTED") ?? ""),
        descricaoOriginal: descricao,
        valorCentavos: paraCentavos(campo(b, "TRNAMT") ?? ""),
        ...(id ? { idExterno: id } : {}),
        ignorarNoTotal: PAGAMENTO_FATURA.test(descricao) || ehMovimentoInvestimento(descricao),
      });
    } catch (e) {
      erros.push({ linha: i + 1, motivo: e instanceof Error ? e.message : String(e) });
    }
  });

  if (blocos.length === 0) throw new ErroFormato("Nenhuma transação encontrada no OFX.");
  return { tipo, transacoes, erros };
}
