/**
 * "Como guardar mais" (pergunta da LeticiaIA, lib/leticia.ts): onde cortar para a reserva chegar antes na meta.
 * Funções puras (tests/conselho-reserva.test.ts). A IA só recebe o contexto daqui (números já calculados,
 * rótulos sem dado pessoal: Pix para pessoas vira "Pix/transferência para pessoa"); conselhoDoApp é a
 * resposta do próprio app, feita só com estes números.
 */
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
