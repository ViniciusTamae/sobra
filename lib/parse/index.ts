import { lerNubankCsv } from "./nubank-csv";
import { lerOfx, pareceOfx } from "./ofx";
import { ErroFormato, type ResultadoLeitura } from "./tipos";

export * from "./tipos";
export { paraCentavos, paraData, normalizarDescricao, ehMovimentoInvestimento } from "./normalize";
export { chavesDeduplicacao } from "./hash";

const ROTULO = { cartao: "Fatura do cartão Nubank", conta: "Extrato da conta Nubank" } as const;

/** Nubank nomeia a fatura pelo vencimento: Nubank_2026-12-06.csv. */
export function vencimentoPeloNome(nomeArquivo: string): string | undefined {
  const m = nomeArquivo.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

/**
 * Fatura aberta = ainda pode ganhar gastos. O Nubank fecha a fatura ~7 dias antes do vencimento.
 * Sem vencimento no nome, usa a transação mais recente: se foi há menos de 7 dias, ainda está aberta.
 */
export function faturaEstaAberta(r: Pick<ResultadoLeitura, "tipo" | "vencimento" | "transacoes">, hoje: string): boolean {
  if (r.tipo !== "cartao") return false;
  const dias = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86_400_000;
  if (r.vencimento) return dias(r.vencimento, hoje) > 7;
  const ultima = r.transacoes.reduce((max, t) => (t.data > max ? t.data : max), "");
  return ultima !== "" && dias(hoje, ultima) < 7;
}

/** Lê o arquivo (já como texto) e devolve as transações no formato padrão. */
export function lerExtrato(nomeArquivo: string, texto: string): ResultadoLeitura {
  const ehOfx = /\.ofx$/i.test(nomeArquivo) || pareceOfx(texto);
  const r = ehOfx ? lerOfx(texto) : lerNubankCsv(texto);
  if (r.transacoes.length === 0) throw new ErroFormato("Nenhuma transação válida no arquivo.");
  const vencimento = r.tipo === "cartao" ? vencimentoPeloNome(nomeArquivo) : undefined;
  return {
    banco: "nubank",
    tipo: r.tipo,
    formato: ehOfx ? "ofx" : "csv",
    descricaoTipo: ROTULO[r.tipo],
    transacoes: r.transacoes,
    erros: r.erros,
    ...(vencimento ? { vencimento } : {}),
  };
}

/** Bytes do arquivo → texto. Tenta UTF-8; se aparecer caractere inválido, lê como Windows-1252 (OFX antigo). */
export function decodificarArquivo(bytes: ArrayBuffer): string {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("�")) return utf8;
  return new TextDecoder("windows-1252").decode(bytes);
}
