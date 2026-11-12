/**
 * CSV para abrir direto no Excel em português: separador ";", vírgula decimal,
 * BOM UTF-8 (acentos certos) e quebra de linha CRLF.
 * Textos que começam com = + - @ (ou tab/CR) ganham um apóstrofo na frente: evita que o Excel
 * execute uma "fórmula" escondida na descrição de um extrato (CSV injection).
 */

export type LinhaExportacao = {
  data: string; // AAAA-MM-DD
  mes: string; // AAAA-MM de referência
  descricaoOriginal: string;
  categoriaNome: string | null;
  contaNome: string;
  valorCentavos: number;
  origem: "regra" | "ia" | "manual";
  ignorarNoTotal: boolean;
};

const CABECALHO = ["Data", "Mês de referência", "Descrição", "Categoria", "Conta", "Valor (R$)", "Origem", "Conta no total"];

function texto(v: string): string {
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function valorBR(centavos: number): string {
  const neg = centavos < 0;
  const abs = Math.abs(centavos);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

function dataBR(data: string): string {
  const [a, m, d] = data.split("-");
  return `${d}/${m}/${a}`;
}

const ORIGEM = { regra: "regra", ia: "IA", manual: "manual" } as const;

export function gerarCsv(linhas: LinhaExportacao[]): string {
  const corpo = linhas.map((l) =>
    [
      dataBR(l.data),
      l.mes,
      texto(l.descricaoOriginal),
      texto(l.categoriaNome ?? "Sem categoria"),
      texto(l.contaNome),
      valorBR(l.valorCentavos),
      ORIGEM[l.origem],
      l.ignorarNoTotal ? "não" : "sim",
    ].join(";"),
  );
  return "﻿" + [CABECALHO.join(";"), ...corpo].join("\r\n") + "\r\n";
}
