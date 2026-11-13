import "server-only";
import { ErroIA, gerarJson, iaLigada } from "@/lib/ai";
import { listarCategoriasCompletas } from "@/lib/categorias";
import { hojeSP } from "@/lib/format";
import { mesAnterior } from "@/lib/metrics";
import { filtrarMotivos, montarPedidoMotivos, resumoDasSugestoes, SCHEMA_MOTIVOS, sugerirOrcamentos, type SugestaoOrcamento } from "@/lib/orcamento";
import { listarMeses } from "@/lib/transacoes";

export type SugestaoComMotivo = SugestaoOrcamento & { motivoDaIA: boolean };
export type ResultadoSugestao = { meses: string[]; sugestoes: SugestaoComMotivo[]; aviso?: string };

/**
 * Sugere orçamentos a partir do que já foi importado. Os valores vêm de lib/orcamento.ts;
 * a IA (se ligada) só reescreve o motivo de cada um, e cada número do texto é conferido.
 * Nada é gravado aqui: quem aplica é você, categoria por categoria.
 */
export async function sugerirOrcamentosComIA(mesHoje = hojeSP().slice(0, 7)): Promise<ResultadoSugestao> {
  const [ts, categorias] = await Promise.all([listarMeses(mesAnterior(mesHoje, 12), mesHoje), listarCategoriasCompletas()]);
  const { meses, sugestoes } = sugerirOrcamentos(ts, categorias, mesHoje);
  const doApp = sugestoes.map((s) => ({ ...s, motivoDaIA: false }));
  if (sugestoes.length === 0) return { meses, sugestoes: [] };
  if (!iaLigada()) return { meses, sugestoes: doApp, aviso: "IA não configurada; motivos escritos pelo app." };

  const resumo = resumoDasSugestoes(meses, sugestoes);
  try {
    const motivos = filtrarMotivos(await gerarJson(montarPedidoMotivos(resumo), SCHEMA_MOTIVOS, { maxTokens: 1200, temperatura: 0.3 }), resumo);
    const comIA = sugestoes.map((s) => {
      const m = motivos.get(s.nome);
      return m ? { ...s, motivo: m, motivoDaIA: true } : { ...s, motivoDaIA: false };
    });
    const faltaram = comIA.filter((s) => !s.motivoDaIA).length;
    return {
      meses,
      sugestoes: comIA,
      ...(faltaram ? { aviso: `${faltaram === comIA.length ? "Os motivos" : `${faltaram} motivo(s)`} da IA não passaram na conferência dos números; usei os do app.` } : {}),
    };
  } catch (e) {
    return { meses, sugestoes: doApp, aviso: e instanceof ErroIA ? `${e.message} Motivos escritos pelo app.` : "A IA falhou; motivos escritos pelo app." };
  }
}
