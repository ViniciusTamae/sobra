/**
 * LeticiaIA: a assistente do app (botão no canto da tela). Funções puras (tests/leticia.test.ts).
 * Regras do app, as mesmas da dica do mês e de "Como guardar mais":
 * - a IA só recebe números já calculados aqui e rótulos sem dado pessoal (Pix para pessoas vira
 *   "Pix/transferência para pessoa"), mais o guia de como o app funciona (lib/leticia-guia.ts);
 * - todo número que ela escrever precisa estar nesse contexto (lib/dica.ts numerosConferem); senão, quem
 *   responde é o próprio app (respostaDoApp), feita só com estes números;
 * - a tela sugerida na resposta só vale se estiver em TELAS.
 */
import { numerosConferem, numerosNoTexto, type ResumoParaIA } from "@/lib/dica";
import { dataCurta, reais } from "@/lib/format";
import { calcularCortes, conselhoDoApp, type BaseReserva, type CategoriaMedia, type ContextoReserva } from "@/lib/conselho-reserva";
import { GUIA, guiaParaIA, secaoDoGuia, TELAS, type Tela } from "@/lib/leticia-guia";
import type { ResumoMes } from "@/lib/metrics";
import type { MesComprometido, Recorrente, SaldoProjetado } from "@/lib/planejamento";
import { rotuloParaIA } from "@/lib/privacidade";
import { mesAno } from "@/lib/reserva";

export const NOME = "LeticiaIA";

export const ASSUNTOS = ["guardar", "gastos_do_mes", "quanto_posso_gastar", "cobrancas", "como_funciona", "livre"] as const;
export type Assunto = (typeof ASSUNTOS)[number];

/** Perguntas prontas (botões no topo da conversa). */
export const PERGUNTAS_PRONTAS: { assunto: Exclude<Assunto, "livre">; texto: string }[] = [
  { assunto: "guardar", texto: "Como guardar mais dinheiro?" },
  { assunto: "gastos_do_mes", texto: "Onde gastei mais este mês?" },
  { assunto: "quanto_posso_gastar", texto: "Quanto ainda posso gastar até o fim do mês?" },
  { assunto: "cobrancas", texto: "Tem alguma cobrança estranha?" },
  { assunto: "como_funciona", texto: "Como funciona o app?" },
];

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Assunto de uma pergunta escrita (decide a resposta do app quando a IA não responde). */
export function assuntoDaPergunta(pergunta: string): Assunto {
  const p = semAcento(pergunta);
  if (/(guardar|economiz|poupar|cortar|corte|reserva|meta)/.test(p)) return "guardar";
  if (/(posso gastar|ainda posso|ate o fim do mes|saldo projetado|vai sobrar|sobrar ate)/.test(p)) return "quanto_posso_gastar";
  if (/(estranh|cobranc|assinatura|fora do (normal|padrao)|anormal|suspeit)/.test(p)) return "cobrancas";
  if (/(gastei mais|maior(es)? gasto|onde (eu )?gast|categoria que mais|mais caro)/.test(p)) return "gastos_do_mes";
  if (/(como |onde fica|onde eu|o que e|o que sao|por que|porque|pra que|para que|funciona|consigo|da para)/.test(p)) return "como_funciona";
  return "livre";
}

const r2 = (centavos: number) => Math.round(centavos) / 100;

export type DadosLeticia = {
  hoje: string;
  mesHoje: string;
  reserva: { base: BaseReserva; categorias: CategoriaMedia[]; contexto: ContextoReserva } | null;
  /** Resumo do mês de hoje para a IA (lib/dica.ts) e o original, para a resposta do app. */
  mes: { paraIA: ResumoParaIA; resumo: ResumoMes } | null;
  saldo: SaldoProjetado | null;
  comprometido: MesComprometido[];
  recorrentes: Recorrente[];
};

/** Dias do hoje até o fim do mês, contando hoje. */
export function diasAteOFimDoMes(hoje: string): number {
  const [a, m, d] = hoje.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate() - d + 1;
}

/** "Quanto ainda posso gastar": o saldo projetado (lib/planejamento.ts) dividido pelos dias que faltam. */
export function quantoPorDia(saldo: SaldoProjetado, hoje: string): number {
  return saldo.projetadoCentavos > 0 ? Math.floor(saldo.projetadoCentavos / diasAteOFimDoMes(hoje)) : 0;
}

/** O que vai para a IA: o guia do app e só números calculados pelo app, com rótulos sem dado pessoal. */
export function montarContexto(d: DadosLeticia) {
  const s = d.saldo;
  const guia = guiaParaIA();
  return {
    hoje: dataCurta(d.hoje),
    dia_de_hoje: Number(d.hoje.slice(8, 10)),
    reserva: d.reserva?.contexto ?? null,
    mes_de_hoje: d.mes?.paraIA ?? null,
    quanto_ainda_posso_gastar: s
      ? {
          saldo_nas_contas_hoje: r2(s.saldoHojeCentavos),
          fatura_que_ainda_vence_este_mes: r2(s.faturaCentavos),
          fatura_vence_dia: s.faturaVencimento ? Number(s.faturaVencimento.slice(8, 10)) : null,
          cobrancas_que_ainda_vao_cair: s.aindaVaoCair.slice(0, 8).map((c) => ({ descricao: rotuloParaIA(c.exemplo), valor: r2(c.centavos), dia: c.dia })),
          sobra_ate_o_fim_do_mes: r2(s.projetadoCentavos),
          dias_ate_o_fim_do_mes: diasAteOFimDoMes(d.hoje),
          por_dia: r2(quantoPorDia(s, d.hoje)),
          observacao: "não conta salário nem outras entradas que ainda vão cair",
        }
      : null,
    parcelas_proximos_meses: d.comprometido.map((c) => ({ mes: mesAno(c.mes), valor: r2(c.centavos), parcelas: c.parcelas })),
    cobrancas_todo_mes: d.recorrentes.slice(0, 10).map((r) => ({
      descricao: rotuloParaIA(r.exemplo),
      por_mes: r2(r.centavos),
      dia: r.dia,
      onde: r.contaTipo === "cartao" ? "cartão" : "conta",
      ja_caiu_este_mes: r.jaCaiu,
    })),
    telas: Object.entries(TELAS).map(([endereco, nome]) => ({ endereco, nome })),
    guia,
    // números citados no guia ("7 dias antes", "30 dias") e anos das datas: a conferência precisa conhecê-los
    numeros_do_guia: [...new Set(guia.flatMap((g) => numerosNoTexto(g.texto)))],
    anos: [...new Set(d.comprometido.map((c) => Number(c.mes.slice(0, 4))))],
  };
}
export type ContextoLeticia = ReturnType<typeof montarContexto>;

export type Mensagem = { papel: "voce" | "ia"; texto: string };

export const SCHEMA_LETICIA = {
  type: "object",
  properties: { resposta: { type: "string" }, tela: { type: ["string", "null"] } },
  required: ["resposta"],
} as const;

export function montarPedido(contexto: ContextoLeticia, historico: Mensagem[], pergunta: string) {
  return [
    {
      role: "system" as const,
      content:
        `Você é a ${NOME}, assistente do Sobra, um app pessoal de controle de gastos de uma pessoa no Brasil. ` +
        "Português do Brasil, tom direto e gentil, até 120 palavras, no campo \"resposta\". " +
        "Perguntas sobre o dinheiro da pessoa: use só os números do JSON (\"reserva\" para guardar mais e a meta, " +
        "\"mes_de_hoje\" para onde gastou mais e o que saiu do padrão, \"quanto_ainda_posso_gastar\", " +
        "\"cobrancas_todo_mes\" e \"parcelas_proximos_meses\"). Valores como R$ 1.234,56. Não faça contas novas nem invente valores. " +
        "Perguntas sobre como o app funciona: responda só com o que está em \"guia\"; se o guia não cobre, diga que não sabe. " +
        "Em \"tela\", ponha o endereço de uma das \"telas\" quando ajudar a pessoa a ir até lá; senão, null. " +
        "Não fale de investimentos específicos nem recomende produto financeiro. Responda só com JSON.",
    },
    { role: "user" as const, content: `Contexto (calculado pelo app):\n${JSON.stringify(contexto)}` },
    ...historico.slice(-6).map((m) => ({ role: m.papel === "voce" ? ("user" as const) : ("assistant" as const), content: m.texto })),
    { role: "user" as const, content: pergunta },
  ];
}

export type Resposta = { texto: string; tela: Tela | null };

const ehTela = (t: unknown): t is Tela => typeof t === "string" && Object.hasOwn(TELAS, t);

/** A resposta da IA, se for texto razoável e só citar números do contexto; tela só se for do app. Senão null. */
export function conferirResposta(bruto: unknown, contexto: ContextoLeticia): Resposta | null {
  const b = bruto as { resposta?: unknown; tela?: unknown } | null;
  if (typeof b?.resposta !== "string") return null;
  const t = b.resposta.trim();
  if (t.length < 10 || t.length > 1200) return null;
  if (!numerosConferem(t, contexto)) return null;
  return { texto: t, tela: ehTela(b.tela) ? b.tela : null };
}

/** "Onde gastei mais este mês?" pelo próprio app. */
function gastosDoMes(d: DadosLeticia): Resposta {
  const r = d.mes?.resumo;
  const cats = (r?.porCategoria ?? []).filter((c) => c.categoriaId !== null && c.centavos > 0).slice(0, 3);
  if (!r || cats.length === 0) return { texto: "Ainda não há gastos com categoria neste mês. Importe ou sincronize e categorize os gastos.", tela: "/gastos" };
  const lista = cats.map((c) => `${c.nome} (${reais(c.centavos)})`).join(", ");
  const subiu = r.anomalias.find((a) => a.tipo === "categoria");
  const extra = subiu && subiu.tipo === "categoria" ? ` ${subiu.categoria} subiu ${subiu.variacaoPct}% em relação à média dos meses anteriores (${reais(subiu.mediaCentavos)}).` : "";
  return { texto: `Os maiores gastos do mês até agora: ${lista}.${extra}`, tela: "/gastos" };
}

/** "Quanto ainda posso gastar até o fim do mês?" pelo próprio app. */
function quantoPosso(d: DadosLeticia): Resposta {
  const s = d.saldo;
  if (!s) return { texto: "Para saber quanto ainda dá para gastar, preciso do saldo das contas: conecte o banco pela sincronização em Ajustes.", tela: "/ajustes" };
  const tirando = [
    s.faturaCentavos > 0 ? `a fatura de ${reais(s.faturaCentavos)} que vence dia ${Number(s.faturaVencimento!.slice(8, 10))}` : null,
    s.aindaVaoCair.length ? `${reais(s.aindaVaoCair.reduce((x, c) => x + c.centavos, 0))} de cobranças que ainda vão cair` : null,
  ].filter(Boolean);
  const base = `Hoje há ${reais(s.saldoHojeCentavos)} nas contas.${tirando.length ? ` Tirando ${tirando.join(" e ")},` : ""}`;
  if (s.projetadoCentavos <= 0)
    return { texto: `${base} faltam ${reais(s.projetadoCentavos)} para fechar o mês: hoje não sobra para gastar sem contar com as entradas que ainda vão cair.`, tela: "/" };
  const dias = diasAteOFimDoMes(d.hoje);
  return {
    texto: `${base} sobram ${reais(s.projetadoCentavos)} até o fim do mês, uns ${reais(quantoPorDia(s, d.hoje))} por dia nos ${dias} dias que faltam. Não conto salário nem outras entradas.`,
    tela: "/",
  };
}

/** "Tem alguma cobrança estranha?" pelo próprio app. */
function cobrancas(d: DadosLeticia): Resposta {
  const fora = d.mes?.resumo.anomalias ?? [];
  const gasto = fora.find((a) => a.tipo === "gasto");
  const cat = fora.find((a) => a.tipo === "categoria");
  const partes: string[] = [];
  if (gasto && gasto.tipo === "gasto")
    partes.push(`${rotuloParaIA(gasto.descricao)} (${reais(gasto.centavos)}) está bem acima do normal em ${gasto.categoria}, que costuma ficar em ${reais(gasto.mediaCentavos)}.`);
  if (cat && cat.tipo === "categoria") partes.push(`${cat.categoria} subiu ${cat.variacaoPct}% em relação à média (${reais(cat.mediaCentavos)}).`);
  const todoMes = d.recorrentes.slice(0, 3).map((r) => `${rotuloParaIA(r.exemplo)} (${reais(r.centavos)})`);
  if (partes.length === 0) partes.push("Nada fora do normal neste mês.");
  if (todoMes.length) partes.push(`Cobranças de todo mês: ${todoMes.join(", ")}.`);
  return { texto: partes.join(" "), tela: gasto || cat ? "/gastos" : null };
}

/** "Como funciona…": a seção do guia que mais combina com a pergunta. */
function doGuia(pergunta: string, assunto: Assunto): Resposta {
  const s = secaoDoGuia(pergunta) ?? (assunto === "como_funciona" ? GUIA[0] : null);
  if (!s) {
    return {
      texto: `Ainda não sei responder isso. Posso ajudar com: ${PERGUNTAS_PRONTAS.map((p) => p.texto.toLowerCase().replace(/\?$/, "")).join("; ")}.`,
      tela: null,
    };
  }
  return { texto: s.texto, tela: s.tela };
}

/** Resposta feita pelo próprio app (IA desligada, falhou ou inventou número). */
export function respostaDoApp(assunto: Assunto, pergunta: string, d: DadosLeticia): Resposta {
  switch (assunto) {
    case "guardar":
      if (!d.reserva) return { texto: "Defina a meta da reserva em \"Editar meta\" para eu calcular onde cortar.", tela: "/reserva" };
      return { texto: conselhoDoApp(d.reserva.base, calcularCortes(d.reserva.base, d.reserva.categorias)), tela: "/reserva" };
    case "gastos_do_mes":
      return gastosDoMes(d);
    case "quanto_posso_gastar":
      return quantoPosso(d);
    case "cobrancas":
      return cobrancas(d);
    default:
      return doGuia(pergunta, assunto);
  }
}

export type Aviso = { texto: string; assunto: Exclude<Assunto, "livre"> | null; tela: Tela | null };

/**
 * Aviso no canto da tela: só quando há algo relevante (nada de aviso todo dia por obrigação). Calculado pelo
 * app, sem IA. Ordem: duplicados para conferir, mês fechando no vermelho, categoria que subiu, gasto fora do normal.
 */
export function avisoDoDia(d: { duplicados: number; saldo: SaldoProjetado | null; resumo: ResumoMes | null }): Aviso | null {
  if (d.duplicados > 0)
    return {
      texto: `${d.duplicados === 1 ? "Tem 1 possível duplicado" : `Tem ${d.duplicados} possíveis duplicados`} para conferir em Gastos.`,
      assunto: null,
      tela: "/gastos/duplicados",
    };
  if (d.saldo && d.saldo.projetadoCentavos < 0)
    return { texto: `Pelas contas de hoje, faltam ${reais(d.saldo.projetadoCentavos)} para fechar o mês. Quer ver o que ainda vai cair?`, assunto: "quanto_posso_gastar", tela: null };
  const cat = d.resumo?.anomalias.find((a) => a.tipo === "categoria");
  if (cat && cat.tipo === "categoria")
    return { texto: `${cat.categoria} subiu ${cat.variacaoPct}% este mês. Quer ver onde dá para guardar mais?`, assunto: "guardar", tela: null };
  const gasto = d.resumo?.anomalias.find((a) => a.tipo === "gasto");
  if (gasto && gasto.tipo === "gasto")
    return { texto: `Um gasto em ${gasto.categoria} saiu do normal este mês. Quer conferir?`, assunto: "cobrancas", tela: null };
  return null;
}
