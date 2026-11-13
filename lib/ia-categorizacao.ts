import { z } from "zod";

/**
 * Tarefa 1 da IA (docs/SPEC.md): categorizar o que as regras não pegaram.
 * Funções puras: montar o pedido e interpretar a resposta. A chamada e o banco ficam em lib/categorize.ts.
 * As descrições que chegam aqui já passaram por lib/privacidade.ts (nada de Pix para pessoas).
 */

export const CONFIANCA_MINIMA = 0.7;
export const LOTE = 25;

export type CategoriaIA = { id: number; nome: string; tipo: "fixo" | "variavel" | "receita" };
export type ExemploIA = { descricao: string; categoria: string };
export type PalpiteIA = { indice: number; categoriaId: number; confianca: number; alternativas: number[] };

export const SCHEMA_CATEGORIZACAO = {
  type: "object",
  properties: {
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: {
          i: { type: "integer" },
          categoria: { type: "string" },
          confianca: { type: "number" },
          alternativas: { type: "array", items: { type: "string" } },
        },
        required: ["i", "categoria", "confianca"],
      },
    },
  },
  required: ["itens"],
} as const;

export function montarPedidoCategorizacao(descricoes: string[], categorias: CategoriaIA[], exemplos: ExemploIA[]) {
  const lista = categorias.filter((c) => c.tipo !== "receita").map((c) => `- ${c.nome}`).join("\n");
  const ex = exemplos.length ? exemplos.map((e) => `${e.descricao} → ${e.categoria}`).join("\n") : "(nenhum ainda)";
  const itens = descricoes.map((d, i) => `${i + 1}. ${d}`).join("\n");
  return [
    {
      role: "system" as const,
      content:
        "Você classifica gastos (cartão de crédito e débito) de uma pessoa no Brasil. " +
        "Para cada descrição, escolha UMA categoria da lista, escrita exatamente como aparece. " +
        "Dê a confiança entre 0 e 1 (1 = certeza). Se não souber, use \"Outros\" com confiança baixa. " +
        "Se o nome não deixar claro que tipo de estabelecimento é (ex.: só um nome próprio ou um código), " +
        "dê confiança de no máximo 0,5: a pessoa vai confirmar. " +
        "Dê também até 2 alternativas da lista. Use o número do item em \"i\". Responda só com JSON.",
    },
    {
      role: "user" as const,
      content: `Categorias:\n${lista}\n\nExemplos já categorizados pela pessoa:\n${ex}\n\nClassifique:\n${itens}`,
    },
  ];
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

const resposta = z.object({
  itens: z.array(
    z.object({
      i: z.coerce.number().int(),
      categoria: z.string(),
      confianca: z.coerce.number(),
      alternativas: z.array(z.string()).optional(),
    }),
  ),
});

/**
 * Transforma a resposta da IA em palpites válidos. Ignora o que não serve (índice fora da lista,
 * categoria inexistente, receita) — a IA pode errar o formato; o app nunca confia sem conferir.
 */
export function interpretarCategorizacao(bruto: unknown, total: number, categorias: CategoriaIA[]): PalpiteIA[] {
  const r = resposta.safeParse(bruto);
  if (!r.success) return [];
  const porNome = new Map(categorias.filter((c) => c.tipo !== "receita").map((c) => [semAcento(c.nome), c.id]));
  const vistos = new Set<number>();
  const palpites: PalpiteIA[] = [];
  for (const item of r.data.itens) {
    const indice = item.i - 1;
    if (indice < 0 || indice >= total || vistos.has(indice)) continue;
    const categoriaId = porNome.get(semAcento(item.categoria));
    if (categoriaId === undefined) continue;
    const confianca = Math.min(1, Math.max(0, Number.isFinite(item.confianca) ? item.confianca : 0));
    const alternativas = [...new Set((item.alternativas ?? []).map((a) => porNome.get(semAcento(a))).filter((id): id is number => id !== undefined && id !== categoriaId))].slice(0, 2);
    vistos.add(indice);
    palpites.push({ indice, categoriaId, confianca, alternativas });
  }
  return palpites;
}
