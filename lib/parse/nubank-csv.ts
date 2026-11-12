import Papa from "papaparse";
import { ehMovimentoInvestimento, paraCentavos, paraData } from "./normalize";
import { ErroFormato, type ErroLinha, type TipoConta, type TransacaoLida } from "./tipos";

/**
 * CSVs do Nubank.
 *
 * Fatura do cartão (`date,title,amount`):
 *   2026-10-31,iFood - NuPay,"78,90"           → compra: valor positivo no arquivo, vira gasto (negativo)
 *   2026-10-05,Pagamento recebido,"- 3.120,45" → pagamento da fatura: fora dos totais
 *   2026-10-12,Loja Exemplo - Parcela 4/10,"100,00"
 *
 * Extrato da conta (`Data,Valor,Identificador,Descrição`):
 *   05/10/2026,-3120.45,a1b2…,Pagamento de fatura → saída já vem negativa
 *   10/10/2026,-500.00,a1b2…,Aplicação RDB         → investimento: fora dos totais
 */

const PAGAMENTO_FATURA_CARTAO = /^PAGAMENTO RECEBIDO$/i;
const PAGAMENTO_FATURA_CONTA = /PAGAMENTO DE FATURA/i;

type Linha = Record<string, string>;

function ler(texto: string): { campos: string[]; linhas: Linha[] } {
  const r = Papa.parse<Linha>(texto.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  return { campos: r.meta.fields ?? [], linhas: r.data };
}

function semAcento(s: string) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function detectarNubankCsv(cabecalho: string[]): TipoConta | null {
  const c = cabecalho.map((h) => semAcento(h.trim().toLowerCase()));
  if (["date", "title", "amount"].every((x) => c.includes(x))) return "cartao";
  if (["data", "valor", "descricao"].every((x) => c.includes(x))) return "conta";
  return null;
}

export function lerNubankCsv(texto: string): { tipo: TipoConta; transacoes: TransacaoLida[]; erros: ErroLinha[] } {
  const { campos, linhas } = ler(texto);
  const tipo = detectarNubankCsv(campos);
  if (!tipo) throw new ErroFormato("Não reconheci este CSV. Use a fatura do cartão ou o extrato da conta do Nubank.");

  const transacoes: TransacaoLida[] = [];
  const erros: ErroLinha[] = [];
  const pega = (l: Linha, ...nomes: string[]) => {
    for (const n of nomes) {
      const k = Object.keys(l).find((x) => semAcento(x) === n);
      if (k && l[k] != null) return String(l[k]).trim();
    }
    return "";
  };

  linhas.forEach((l, i) => {
    const numero = i + 2; // linha 1 é o cabeçalho
    try {
      if (tipo === "cartao") {
        const descricao = pega(l, "title");
        if (!descricao) throw new Error("sem descrição");
        const valorArquivo = paraCentavos(pega(l, "amount"));
        transacoes.push({
          data: paraData(pega(l, "date")),
          descricaoOriginal: descricao,
          valorCentavos: -valorArquivo, // na fatura, compra vem positiva
          ignorarNoTotal: PAGAMENTO_FATURA_CARTAO.test(descricao),
        });
      } else {
        const descricao = pega(l, "descricao");
        if (!descricao) throw new Error("sem descrição");
        const id = pega(l, "identificador");
        transacoes.push({
          data: paraData(pega(l, "data")),
          descricaoOriginal: descricao,
          valorCentavos: paraCentavos(pega(l, "valor")),
          ...(id ? { idExterno: id } : {}),
          ignorarNoTotal: PAGAMENTO_FATURA_CONTA.test(descricao) || ehMovimentoInvestimento(descricao),
        });
      }
    } catch (e) {
      erros.push({ linha: numero, motivo: e instanceof Error ? e.message : String(e) });
    }
  });

  return { tipo, transacoes, erros };
}
