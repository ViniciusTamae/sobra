import type { ResumoMes } from "@/lib/metrics";
import { rotuloParaIA } from "@/lib/privacidade";
import { nomeMes, reais } from "@/lib/format";

/**
 * Tarefa 2 da IA (docs/SPEC.md): a dica do mês. Funções puras.
 * Regra de ouro: nenhum número da tela vem da IA, e todo número que a IA escrever
 * precisa existir no resumo que ela recebeu. Se não existir, a dica é descartada.
 */

const r2 = (centavos: number) => Math.round(centavos) / 100;

export type ResumoParaIA = ReturnType<typeof montarResumoParaIA>;

/** O que vai para a IA: só números já calculados e rótulos sem dados pessoais. */
export function montarResumoParaIA(r: ResumoMes & { provisorio?: boolean; mesesReserva?: number }) {
  const variaveis = r.porCategoria.filter((c) => c.tipo === "variavel" && c.categoriaId !== null).slice(0, 3);
  return {
    mes: nomeMes(r.mes),
    provisorio: Boolean(r.provisorio),
    entrou: r2(r.totais.entrouCentavos),
    saiu: r2(r.totais.saiuCentavos),
    sobrou: r2(r.totais.sobrouCentavos),
    variacao_sobra_vs_mes_anterior_pct: r.variacaoSobraPct,
    taxa_poupanca_pct: r.taxaPoupancaPct,
    gastos_fixos: r2(r.fixoVsVariavel.fixoCentavos),
    gastos_variaveis: r2(r.fixoVsVariavel.variavelCentavos),
    por_categoria: r.porCategoria.slice(0, 8).map((c) => ({ categoria: c.nome, valor: r2(c.centavos), tipo: c.tipo ?? "sem categoria" })),
    fora_do_padrao: r.anomalias.slice(0, 4).map((a) =>
      a.tipo === "gasto"
        ? { tipo: "gasto acima do normal", descricao: rotuloParaIA(a.descricao), categoria: a.categoria, valor: r2(a.centavos), media_da_categoria: r2(a.mediaCentavos) }
        : { tipo: "categoria subiu", categoria: a.categoria, valor: r2(a.centavos), media_3_meses: r2(a.mediaCentavos), aumento_pct: a.variacaoPct },
    ),
    recorrentes: r.recorrentes.slice(0, 5).map((x) => ({ descricao: rotuloParaIA(x.descricao), por_mes: r2(x.valorMensalCentavos), por_ano: r2(x.valorAnualCentavos) })),
    reserva: {
      guardado: r2(r.reserva.atualCentavos),
      meta: r2(r.reserva.metaCentavos),
      meses_de_custo_fixo: r.mesesReserva ?? 6,
      progresso_pct: r.reserva.pct,
      faltam_meses_no_ritmo_atual: r.reserva.faltamMeses,
    },
    // Para a IA poder sugerir economia sem inventar números.
    percentual_de_corte_sugerido: 20,
    economias_possiveis: variaveis.map((c) => ({ categoria: c.nome, cortando_20pct_por_mes: r2(Math.round(c.centavos * 0.2)) })),
  };
}

export const SCHEMA_DICA = {
  type: "object",
  properties: { dicas: { type: "array", items: { type: "string" } } },
  required: ["dicas"],
} as const;

export function montarPedidoDica(resumo: ResumoParaIA) {
  return [
    {
      role: "system" as const,
      content:
        "Você ajuda uma pessoa no Brasil a entender o próprio mês financeiro. Escreva em português do Brasil, " +
        "tom direto e gentil, em 1 a 3 parágrafos curtos (no total até 120 palavras), no campo \"dicas\". " +
        "Fale do que sobrou, de 1 ou 2 pontos de atenção e de 1 sugestão prática; se fizer sentido, da reserva. " +
        "Se \"sobrou\" for negativo, diga \"faltaram R$ X\" (com o valor sem sinal), nunca \"sobrou R$ -X\". " +
        "Se \"provisorio\" for true, avise que o mês ainda não fechou (fatura aberta ou extrato da conta faltando). " +
        "Use SOMENTE números que estão no JSON, escritos como R$ 1.234,56 ou 12%. Não invente valores nem faça contas novas. " +
        "Para sugerir economia, use os valores de \"economias_possiveis\". Responda só com JSON.",
    },
    { role: "user" as const, content: JSON.stringify(resumo) },
  ];
}

/** Números citados no texto (R$ 1.234,56 · 1.234 · 12% · 3,5), já como número. */
export function numerosNoTexto(texto: string): number[] {
  const achados = texto.match(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g) ?? [];
  return achados.map((n) => Number(n.replace(/\./g, "").replace(",", ".")));
}

/** Todos os números do resumo (recursivo). */
function numerosDoResumo(o: unknown, acc: number[] = []): number[] {
  if (typeof o === "number" && Number.isFinite(o)) acc.push(o);
  else if (Array.isArray(o)) o.forEach((x) => numerosDoResumo(x, acc));
  else if (o && typeof o === "object") Object.values(o).forEach((x) => numerosDoResumo(x, acc));
  return acc;
}

/**
 * Cada número do texto precisa estar no resumo (com até R$ 1 de arredondamento),
 * ou ser uma contagem pequena (1 a 12: "2 pedidos", "6 meses") ou o ano.
 */
export function numerosConferem(texto: string, resumo: ResumoParaIA): boolean {
  const permitidos = numerosDoResumo(resumo).map(Math.abs);
  const anoAtual = new Date().getFullYear();
  return numerosNoTexto(texto).every(
    (n) => (Number.isInteger(n) && n >= 0 && n <= 12) || n === anoAtual || n === anoAtual - 1 || permitidos.some((p) => Math.abs(p - n) <= 1),
  );
}

/** Mantém só as dicas sem número inventado; até 3, sem textos vazios ou longos demais. */
export function filtrarDicas(bruto: unknown, resumo: ResumoParaIA): string[] {
  const dicas = (bruto as { dicas?: unknown })?.dicas;
  if (!Array.isArray(dicas)) return [];
  return dicas
    .filter((d): d is string => typeof d === "string")
    .map((d) => d.trim())
    .filter((d) => d.length >= 10 && d.length <= 700 && numerosConferem(d, resumo))
    .slice(0, 3);
}

/** Dica feita pelo próprio app (sem IA): usada quando a IA está desligada, falha ou inventa número. */
export function dicaDoApp(r: ResumoMes): string[] {
  const dicas: string[] = [];
  const subiu = r.anomalias.find((a) => a.tipo === "categoria");
  const maiorVariavel = r.porCategoria.find((c) => c.tipo === "variavel" && c.categoriaId !== null);
  if (subiu && subiu.tipo === "categoria") {
    dicas.push(`${subiu.categoria} subiu ${subiu.variacaoPct}% e chegou a ${reais(subiu.centavos)} (a média dos meses anteriores era ${reais(subiu.mediaCentavos)}).`);
  } else if (maiorVariavel) {
    dicas.push(`${maiorVariavel.nome} foi o maior gasto variável: ${reais(maiorVariavel.centavos)}. Cortar 20% deixaria uns ${reais(Math.round(maiorVariavel.centavos * 0.2))} a mais na sobra.`);
  }
  if (r.reserva.metaCentavos > 0 && r.reserva.faltamMeses && r.reserva.faltamMeses > 0 && r.reserva.faltamMeses <= 60) {
    dicas.push(`No ritmo deste mês, a reserva chega na meta em uns ${r.reserva.faltamMeses} ${r.reserva.faltamMeses === 1 ? "mês" : "meses"}.`);
  } else if (r.totais.sobrouCentavos < 0) {
    dicas.push(`Este mês saiu mais do que entrou (${reais(-r.totais.sobrouCentavos)} a mais). Vale olhar os maiores gastos variáveis.`);
  }
  return dicas.length ? dicas : ["Importe mais extratos para o Sobra conseguir comparar os meses e sugerir onde economizar."];
}
