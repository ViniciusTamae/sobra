import "server-only";
import { z } from "zod";
import { ErroIA, gerarJson, iaLigada } from "@/lib/ai";
import { hojeSP } from "@/lib/format";
import { gastosPorCategoria } from "@/lib/metrics";
import { detectarRecorrentes } from "@/lib/planejamento";
import { mesMais } from "@/lib/reserva";
import { lerReserva } from "@/lib/reserva-tela";
import { listarMeses } from "@/lib/transacoes";
import {
  calcularCortes,
  conferirResposta,
  conselhoDoApp,
  montarContextoReserva,
  montarPedidoConselho,
  PERGUNTA_PADRAO,
  SCHEMA_CONSELHO,
  type BaseReserva,
  type CategoriaMedia,
} from "@/lib/conselho-reserva";

export const pedidoConselho = z.object({
  pergunta: z.string().trim().max(400).optional(),
  historico: z
    .array(z.object({ papel: z.enum(["voce", "ia"]), texto: z.string().trim().min(1).max(1200) }))
    .max(12)
    .default([]),
});

/** Médias por categoria dos 3 meses fechados antes do mês de hoje. */
async function dados(mesHoje: string) {
  const [r, lista] = await Promise.all([lerReserva(mesHoje), listarMeses(mesMais(mesHoje, -4), mesHoje)]);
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
  return { base, categorias, cobrancas };
}

export type RespostaConselho = { texto: string; fonte: "ia" | "app" };

/**
 * Uma rodada da conversa. Sem IA (desligada, erro ou número inventado), responde com o conselho do app.
 * Nada aqui grava no banco: a conversa vive só na tela.
 */
export async function conversarSobreReserva(e: z.infer<typeof pedidoConselho>): Promise<RespostaConselho> {
  const { base, categorias, cobrancas } = await dados(hojeSP().slice(0, 7));
  const doApp = (): RespostaConselho => ({ texto: conselhoDoApp(base, calcularCortes(base, categorias)), fonte: "app" });
  if (!iaLigada() || base.metaCentavos <= 0 || base.faltaCentavos <= 0) return doApp();
  const contexto = montarContextoReserva(base, categorias, cobrancas);
  try {
    const bruto = await gerarJson(montarPedidoConselho(contexto, e.historico, e.pergunta || PERGUNTA_PADRAO), SCHEMA_CONSELHO, { maxTokens: 500, temperatura: 0.3 });
    const texto = conferirResposta(bruto, contexto);
    return texto ? { texto, fonte: "ia" } : doApp();
  } catch (err) {
    if (!(err instanceof ErroIA)) throw err;
    return doApp();
  }
}
