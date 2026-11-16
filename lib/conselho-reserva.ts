/**
 * "Como guardar mais" (tela Reserva): conversa com a IA sobre onde cortar para chegar antes na meta.
 * Funções puras (tests/conselho-reserva.test.ts). Regras do app:
 * - a IA só recebe este contexto (números já calculados aqui, rótulos sem dado pessoal: Pix para pessoas
 *   vira "Pix/transferência para pessoa");
 * - todo número que a IA escrever precisa estar no contexto (lib/dica.ts numerosConferem); senão, a resposta
 *   é trocada pela do próprio app (conselhoDoApp), feita só com estes números.
 */
import { numerosConferem } from "@/lib/dica";
import { reais } from "@/lib/format";
import { rotuloParaIA } from "@/lib/privacidade";
import { projetar } from "@/lib/reserva";

const r2 = (centavos: number) => Math.round(centavos) / 100;
export const CORTE_PCT = 20;

export type CategoriaMedia = { categoria: string; mediaMensalCentavos: number; tipo: "fixo" | "variavel" | "receita" | null };
export type BaseReserva = { guardadoCentavos: number; metaCentavos: number; faltaCentavos: number; ritmoMensalCentavos: number; mesHoje: string };

export type Corte = {
  categoria: string;
  mediaMensalCentavos: number;
  porMesCentavos: number;
  /** Mês/ano em que a meta chega guardando o ritmo atual + o corte. */
  metaChegaEm: string | null;
  mesesAMenos: number | null;
};

export type ContextoReserva = ReturnType<typeof montarContextoReserva>;

/** Cortes de 20% nas maiores categorias variáveis (média dos últimos meses), com a nova data da meta. */
export function calcularCortes(base: BaseReserva, categorias: CategoriaMedia[], quantos = 5): Corte[] {
  const atual = projetar(base.guardadoCentavos, base.metaCentavos, base.ritmoMensalCentavos, base.mesHoje);
  return categorias
    .filter((c) => c.tipo === "variavel" && c.mediaMensalCentavos > 0)
    .sort((a, b) => b.mediaMensalCentavos - a.mediaMensalCentavos)
    .slice(0, quantos)
    .map((c) => {
      const porMes = Math.round((c.mediaMensalCentavos * CORTE_PCT) / 100);
      const p = projetar(base.guardadoCentavos, base.metaCentavos, Math.max(0, base.ritmoMensalCentavos) + porMes, base.mesHoje);
      return {
        categoria: c.categoria,
        mediaMensalCentavos: c.mediaMensalCentavos,
        porMesCentavos: porMes,
        metaChegaEm: p?.mesAno ?? null,
        mesesAMenos: p && atual ? atual.meses - p.meses : null,
      };
    });
}

/** O que vai para a IA: só números calculados pelo app e rótulos sem dados pessoais. */
export function montarContextoReserva(base: BaseReserva, categorias: CategoriaMedia[], cobrancas: { descricaoOriginal: string; centavos: number }[]) {
  const atual = projetar(base.guardadoCentavos, base.metaCentavos, base.ritmoMensalCentavos, base.mesHoje);
  const cortes = calcularCortes(base, categorias);
  const datas = [atual?.mesAno, ...cortes.map((c) => c.metaChegaEm)].filter((x): x is string => Boolean(x));
  return {
    guardado: r2(base.guardadoCentavos),
    meta: r2(base.metaCentavos),
    falta: r2(base.faltaCentavos),
    guarda_por_mes_hoje: r2(base.ritmoMensalCentavos),
    meta_chega_em: atual?.mesAno ?? null,
    meses_ate_a_meta: atual?.meses ?? null,
    percentual_de_corte: CORTE_PCT,
    cortes_possiveis: cortes.map((c) => ({
      categoria: c.categoria,
      gasto_medio_por_mes: r2(c.mediaMensalCentavos),
      cortando_por_mes: r2(c.porMesCentavos),
      meta_chegaria_em: c.metaChegaEm,
      meses_a_menos: c.mesesAMenos,
    })),
    cobrancas_todo_mes: cobrancas.slice(0, 6).map((x) => ({ descricao: rotuloParaIA(x.descricaoOriginal), por_mes: r2(x.centavos) })),
    // anos que aparecem nas datas acima ("jul/2027"): a checagem de números precisa conhecê-los
    anos: [...new Set(datas.map((d) => Number(d.slice(-4))))],
  };
}

export type Mensagem = { papel: "voce" | "ia"; texto: string };

export const SCHEMA_CONSELHO = {
  type: "object",
  properties: { resposta: { type: "string" } },
  required: ["resposta"],
} as const;

export const PERGUNTA_PADRAO = "Onde eu posso economizar para chegar antes na meta da reserva de emergência?";

export function montarPedidoConselho(contexto: ContextoReserva, historico: Mensagem[], pergunta: string) {
  return [
    {
      role: "system" as const,
      content:
        "Você ajuda uma pessoa no Brasil a montar a reserva de emergência mais rápido. Português do Brasil, tom direto e gentil, " +
        "até 120 palavras, no campo \"resposta\". Aponte 1 a 3 gastos para cortar e diga quanto antes a meta chegaria, " +
        "usando \"cortes_possiveis\" (cortando_por_mes e meta_chegaria_em) e \"cobrancas_todo_mes\". " +
        "Use SOMENTE números que estão no JSON (valores como R$ 1.234,56; datas como jul/2027). Não faça contas novas nem invente valores. " +
        "Se \"guarda_por_mes_hoje\" for 0 ou negativo, diga que hoje não está sobrando para guardar e que qualquer corte ajuda. " +
        "Não fale de investimentos específicos nem dê recomendação de produto financeiro. Responda só com JSON.",
    },
    { role: "user" as const, content: `Meus números (calculados pelo app):\n${JSON.stringify(contexto)}` },
    ...historico.slice(-6).map((m) => ({ role: m.papel === "voce" ? ("user" as const) : ("assistant" as const), content: m.texto })),
    { role: "user" as const, content: pergunta },
  ];
}

/** A resposta da IA, se for texto razoável e só citar números do contexto; senão null. */
export function conferirResposta(bruto: unknown, contexto: ContextoReserva): string | null {
  const r = (bruto as { resposta?: unknown })?.resposta;
  if (typeof r !== "string") return null;
  const t = r.trim();
  if (t.length < 10 || t.length > 1200) return null;
  return numerosConferem(t, contexto) ? t : null;
}

/** Conselho feito pelo próprio app (IA desligada, falhou ou inventou número). */
export function conselhoDoApp(base: BaseReserva, cortes: Corte[]): string {
  if (base.metaCentavos <= 0) return "Defina a meta da reserva em \"Editar meta\" para eu calcular onde cortar e quando ela chega.";
  if (base.faltaCentavos <= 0) return "A meta da reserva já foi batida. Daqui para frente, o que sobrar pode ir para outros objetivos.";
  const c = cortes[0];
  if (!c) return "Ainda não há gastos variáveis suficientes nos últimos meses para sugerir um corte. Categorize os gastos e volte aqui.";
  const quando = c.metaChegaEm ? ` a meta chega em ${c.metaChegaEm}` : "";
  const antes = c.mesesAMenos && c.mesesAMenos > 0 ? ` (${c.mesesAMenos} ${c.mesesAMenos === 1 ? "mês" : "meses"} antes)` : "";
  const outro = cortes[1] ? ` Depois, ${cortes[1].categoria}: cortar ${CORTE_PCT}% guarda mais ${reais(cortes[1].porMesCentavos)} por mês.` : "";
  return `${c.categoria} está em ${reais(c.mediaMensalCentavos)} por mês. Cortando ${CORTE_PCT}% (${reais(c.porMesCentavos)} por mês) e guardando essa diferença,${quando}${antes}.${outro}`;
}
