import "server-only";
import { z } from "zod";
import { ErroIA, gerarJson, iaLigada } from "@/lib/ai";
import { montarContextoReserva, type BaseReserva, type CategoriaMedia } from "@/lib/conselho-reserva";
import { montarResumoParaIA } from "@/lib/dica";
import { contarDuplicados } from "@/lib/duplicados-db";
import { hojeSP } from "@/lib/format";
import { gastosPorCategoria } from "@/lib/metrics";
import { detectarRecorrentes } from "@/lib/planejamento";
import { lerPlanejamento } from "@/lib/planejamento-tela";
import { mesMais } from "@/lib/reserva";
import { lerReserva } from "@/lib/reserva-tela";
import { resumoParaTela } from "@/lib/resumo";
import { listarMeses } from "@/lib/transacoes";
import {
  ASSUNTOS,
  assuntoDaPergunta,
  avisoDoDia,
  conferirResposta,
  montarContexto,
  montarPedido,
  PERGUNTAS_PRONTAS,
  respostaDoApp,
  SCHEMA_LETICIA,
  type Aviso,
  type DadosLeticia,
  type Resposta,
} from "@/lib/leticia";

export const pedidoLeticia = z.object({
  /** Pergunta pronta escolhida; sem ele, o assunto sai do texto da pergunta. */
  assunto: z.enum(ASSUNTOS).optional(),
  pergunta: z.string().trim().max(400).optional(),
  historico: z
    .array(z.object({ papel: z.enum(["voce", "ia"]), texto: z.string().trim().min(1).max(1200) }))
    .max(12)
    .default([]),
});

/** Reserva: médias por categoria dos 3 meses fechados antes do mês de hoje (para os cortes). Sem meta, null. */
async function dadosReserva(mesHoje: string): Promise<DadosLeticia["reserva"]> {
  const [r, lista] = await Promise.all([lerReserva(mesHoje), listarMeses(mesMais(mesHoje, -4), mesHoje)]);
  if (r.metaCentavos <= 0) return null;
  const meses = [1, 2, 3].map((k) => mesMais(mesHoje, -k));
  const somas = new Map<string, CategoriaMedia>();
  for (const m of meses) {
    for (const f of gastosPorCategoria(lista, m)) {
      if (f.categoriaId === null) continue;
      const atual = somas.get(f.nome) ?? { categoria: f.nome, mediaMensalCentavos: 0, tipo: f.tipo ?? null };
      atual.mediaMensalCentavos += f.centavos / meses.length;
      somas.set(f.nome, atual);
    }
  }
  const categorias = [...somas.values()].map((c) => ({ ...c, mediaMensalCentavos: Math.round(c.mediaMensalCentavos) }));
  const base: BaseReserva = {
    guardadoCentavos: r.guardadoCentavos,
    metaCentavos: r.metaCentavos,
    faltaCentavos: r.faltaCentavos,
    ritmoMensalCentavos: r.ritmoMensalCentavos,
    mesHoje,
  };
  const cobrancas = detectarRecorrentes(lista, mesHoje).map((x) => ({ descricaoOriginal: x.exemplo, centavos: x.centavos }));
  return { base, categorias, contexto: montarContextoReserva(base, categorias, cobrancas) };
}

/** Todos os números que a LeticiaIA pode usar, calculados pelo app (nada aqui vem da IA). */
export async function dadosLeticia(hoje: string = hojeSP()): Promise<DadosLeticia> {
  const mesHoje = hoje.slice(0, 7);
  const [reserva, resumo, plan] = await Promise.all([dadosReserva(mesHoje), resumoParaTela(mesHoje), lerPlanejamento(hoje)]);
  return {
    hoje,
    mesHoje,
    reserva,
    mes: resumo.temDados ? { paraIA: montarResumoParaIA(resumo), resumo } : null,
    saldo: plan.saldo,
    comprometido: plan.comprometido,
    recorrentes: plan.recorrentes,
  };
}

/** `iaLigada`: a tela avisa quando a resposta é do app porque a da IA não passou na conferência. */
export type RespostaLeticia = Resposta & { fonte: "ia" | "app"; iaLigada: boolean };

/**
 * Uma rodada da conversa. Sem IA (desligada, erro ou número inventado), responde o próprio app.
 * Nada aqui grava no banco: a conversa vive só na tela.
 */
export async function conversarComLeticia(e: z.infer<typeof pedidoLeticia>): Promise<RespostaLeticia> {
  const pronta = PERGUNTAS_PRONTAS.find((p) => p.assunto === e.assunto);
  const pergunta = e.pergunta || pronta?.texto || PERGUNTAS_PRONTAS[0].texto;
  const assunto = e.pergunta ? assuntoDaPergunta(e.pergunta) : (e.assunto ?? "guardar");
  const d = await dadosLeticia();
  const ligada = iaLigada();
  const doApp = (): RespostaLeticia => ({ ...respostaDoApp(assunto, pergunta, d), fonte: "app", iaLigada: ligada });
  // Guardar mais sem meta: não há o que a IA calcular; o app pede a meta.
  if (!ligada || (assunto === "guardar" && !d.reserva)) return doApp();
  const contexto = montarContexto(d);
  try {
    const bruto = await gerarJson(montarPedido(contexto, e.historico, pergunta), SCHEMA_LETICIA, { maxTokens: 500, temperatura: 0.3 });
    const r = conferirResposta(bruto, contexto);
    return r ? { ...r, fonte: "ia", iaLigada: true } : doApp();
  } catch (err) {
    if (!(err instanceof ErroIA)) throw err;
    return doApp();
  }
}

/** Aviso do canto da tela (sem IA): só quando há algo relevante. */
export async function avisoDaLeticia(hoje: string = hojeSP()): Promise<Aviso | null> {
  const mesHoje = hoje.slice(0, 7);
  const [duplicados, resumo, plan] = await Promise.all([contarDuplicados(), resumoParaTela(mesHoje), lerPlanejamento(hoje)]);
  return avisoDoDia({ duplicados, saldo: plan.saldo, resumo: resumo.temDados ? resumo : null });
}
