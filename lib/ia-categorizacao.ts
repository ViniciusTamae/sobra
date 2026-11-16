import { z } from "zod";

/**
 * Tarefa 1 da IA (docs/SPEC.md): categorizar o que as regras não pegaram.
 * Funções puras: montar o pedido e interpretar a resposta. A chamada e o banco ficam em lib/categorize.ts.
 * As descrições que chegam aqui já passaram por lib/privacidade.ts (nada de Pix para pessoas).
 */

export const CONFIANCA_MINIMA = 0.7;
export const LOTE = 25;
/** Versão do pedido (guardada em transacoes.ia_versao para comparar o acerto antes e depois). */
export const VERSAO_PEDIDO = 2;
/** Quantos exemplos seus vão em cada pedido. */
export const MAX_EXEMPLOS = 25;

/** O que entra em cada categoria inicial (a IA confunde menos com uma linha de contexto). */
const DESCRICAO_PADRAO: Record<string, string> = {
  moradia: "aluguel, condomínio, luz, água, gás, internet de casa",
  mercado: "supermercado, padaria, açougue, hortifruti, atacadista",
  familia: "despesas com filhos, pais, escola das crianças, presentes de família",
  delivery: "apps e restaurantes por entrega (iFood, Rappi, Zé Delivery)",
  transporte: "Uber, 99, táxi, ônibus, metrô, estacionamento avulso",
  carro: "combustível, posto, oficina, IPVA, seguro do carro, pedágio",
  assinaturas: "streaming, apps, academia, planos mensais",
  saude: "farmácia, consultas, exames, plano de saúde",
  educacao: "cursos, livros, faculdade, idiomas",
  lazer: "bares, restaurantes no local, cinema, viagens, shows",
  compras: "lojas, roupas, eletrônicos, marketplaces",
  "impostos pj": "DAS, impostos e taxas da empresa",
  outros: "o que não se encaixa nas outras",
};

const semAcentoMin = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/**
 * Lista de categorias com uma linha do que entra em cada uma e lojas suas de exemplo:
 * "- Delivery: apps e restaurantes por entrega (iFood, Rappi) — suas: IFOOD, RAPPI".
 */
export function descreverCategorias(categorias: CategoriaIA[], exemplos: ExemploIA[]): string {
  return categorias
    .filter((c) => c.tipo !== "receita")
    .map((c) => {
      const base = DESCRICAO_PADRAO[semAcentoMin(c.nome)];
      const suas = [...new Set(exemplos.filter((e) => e.categoria === c.nome).map((e) => e.descricao))].slice(0, 3);
      return `- ${c.nome}${base ? `: ${base}` : ""}${suas.length ? ` — suas: ${suas.join(", ")}` : ""}`;
    })
    .join("\n");
}

const PALAVRAS_VAZIAS = new Set(["COM", "DE", "DA", "DO", "DOS", "DAS", "LTDA", "PAG", "PAGAMENTO", "COMPRA", "LOJA", "NUPAY", "BR"]);
const palavras = (d: string) => new Set(semAcentoMin(d).toUpperCase().split(/[^A-Z0-9]+/).filter((p) => p.length >= 3 && !PALAVRAS_VAZIAS.has(p)));

/**
 * Exemplos para o lote: primeiro os seus que se parecem com algum item (palavra em comum), depois os mais
 * recentes. Os candidatos já vêm em ordem de prioridade (suas escolhas, depois regras; mais novos antes).
 */
export function escolherExemplos(lote: string[], candidatos: ExemploIA[], max = MAX_EXEMPLOS): ExemploIA[] {
  const doLote = lote.map(palavras);
  const pontos = (e: ExemploIA) => {
    const p = palavras(e.descricao);
    return Math.max(0, ...doLote.map((l) => [...p].filter((x) => l.has(x)).length));
  };
  return candidatos
    .map((e, ordem) => ({ e, ordem, pontos: pontos(e) }))
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .slice(0, max)
    .map((x) => x.e);
}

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
  const lista = descreverCategorias(categorias, exemplos);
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
        "Os exemplos são escolhas da própria pessoa e valem mais que o seu palpite: se um item for da mesma loja ou " +
        "muito parecido com um exemplo, use a categoria do exemplo com confiança alta. " +
        "Dê também até 2 alternativas da lista. Use o número do item em \"i\". Responda só com JSON.",
    },
    {
      role: "user" as const,
      content: `Categorias (nome: o que entra — suas: lojas suas já nela):\n${lista}\n\nExemplos já categorizados pela pessoa:\n${ex}\n\nClassifique:\n${itens}`,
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

/** "Palpites da IA que você manteve: 82% (45 de 55)" e a comparação antes × depois da melhoria (versão 1 × 2). */
export function textoAcerto(acertos: { versao: number; palpites: number; aceitos: number }[]): { principal: string; comparacao: string | null } | null {
  const total = acertos.reduce((s, a) => s + a.palpites, 0);
  if (total === 0) return null;
  const aceitos = acertos.reduce((s, a) => s + a.aceitos, 0);
  const pct = (a: number, p: number) => Math.round((a / p) * 100);
  const v1 = acertos.find((a) => a.versao === 1);
  const v2 = acertos.find((a) => a.versao === VERSAO_PEDIDO);
  return {
    principal: `Palpites da IA que você manteve: ${pct(aceitos, total)}% (${aceitos} de ${total}).`,
    comparacao:
      v1 && v2 && v1.palpites > 0 && v2.palpites > 0
        ? `Antes da melhoria: ${pct(v1.aceitos, v1.palpites)}% de ${v1.palpites} · depois: ${pct(v2.aceitos, v2.palpites)}% de ${v2.palpites}.`
        : null,
  };
}
