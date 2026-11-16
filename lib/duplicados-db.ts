import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { db } from "@/lib/db";
import { decifrar, decifrarCentavos, hmac } from "@/lib/crypto";
import { acharDuplicados, chaveDuplicado, qualFica, type LinhaDup } from "@/lib/duplicados";

const CTX_CHAVE = "duplicados.chave";

export type LinhaDuplicada = LinhaDup & { categoriaNome: string | null; categoriaCor: string | null; fonte: "arquivo" | "banco" | "manual"; contaNome: string };
export type GrupoDuplicado = { chave: string; linhas: LinhaDuplicada[]; fica: number };

/** Só os dias com 2+ lançamentos na mesma conta (filtro barato no banco, sem decifrar tudo). */
async function candidatos(sql: postgres.Sql): Promise<LinhaDuplicada[]> {
  const r = await sql<
    {
      id: number;
      conta_id: number;
      conta_nome: string;
      data: string;
      valor_cifrado: string;
      descricao_original_cifrada: string;
      categoria_id: number | null;
      categoria_nome: string | null;
      categoria_cor: string | null;
      origem_categoria: "regra" | "ia" | "manual";
      precisa_revisao: boolean;
      formato: string | null;
    }[]
  >`
    select t.id, t.conta_id, c.nome as conta_nome, to_char(t.data, 'YYYY-MM-DD') as data, t.valor_cifrado, t.descricao_original_cifrada,
           t.categoria_id, k.nome as categoria_nome, k.cor as categoria_cor, t.origem_categoria, t.precisa_revisao, i.formato
      from transacoes t
      join contas c on c.id = t.conta_id
      left join categorias k on k.id = t.categoria_id
      left join importacoes i on i.id = t.importacao_id
     where (t.conta_id, t.data) in (select conta_id, data from transacoes group by 1, 2 having count(*) > 1)`;
  return r.map((l) => ({
    id: l.id,
    contaId: l.conta_id,
    contaNome: l.conta_nome,
    data: l.data,
    valorCentavos: decifrarCentavos(l.valor_cifrado, "transacoes.valor"),
    descricaoOriginal: decifrar(l.descricao_original_cifrada, "transacoes.descricao_original"),
    categoriaId: l.categoria_id,
    categoriaNome: l.categoria_nome,
    categoriaCor: l.categoria_cor,
    origem: l.origem_categoria,
    precisaRevisao: l.precisa_revisao,
    fonte: l.formato === "pluggy" ? "banco" : l.formato ? "arquivo" : "manual",
  }));
}

async function decididos(sql: postgres.Sql): Promise<Set<string>> {
  return new Set((await sql<{ chave_hash: string }[]>`select chave_hash from duplicados_ignorados`).map((x) => x.chave_hash));
}

export async function listarDuplicados(sql: postgres.Sql = db()): Promise<GrupoDuplicado[]> {
  const [linhas, ok] = await Promise.all([candidatos(sql), decididos(sql)]);
  return acharDuplicados(linhas, (k) => ok.has(hmac(k, CTX_CHAVE))).map((g) => ({ ...g, fica: qualFica(g.linhas).id }));
}

/** Quantos grupos estão esperando conferência (aviso em Gastos, Importar e Sincronizar agora). */
export async function contarDuplicados(sql: postgres.Sql = db()): Promise<number> {
  return (await listarDuplicados(sql)).length;
}

export const decisaoDuplicado = z.object({
  ids: z.array(z.number().int().positive()).min(2).max(20),
  decisao: z.enum(["apagar_copias", "diferentes"]),
});

export class GrupoInvalido extends Error {}

/**
 * Aplica a decisão. O servidor confere de novo que os ids formam um grupo de duplicados (mesma chave).
 * - apagar_copias: fica um (qualFica) e as cópias são apagadas; o hash delas vai para transacoes_apagadas
 *   (a próxima importação/sincronização não traz de volta).
 * - diferentes: guarda o HMAC da chave; não pergunta de novo.
 */
export async function decidirDuplicado(e: z.infer<typeof decisaoDuplicado>): Promise<{ apagadas: number; fica: number | null }> {
  return db().begin(async (tx) => {
    const sql = tx as unknown as postgres.Sql;
    const todas = await candidatos(sql);
    const linhas = todas.filter((l) => e.ids.includes(l.id));
    if (linhas.length !== new Set(e.ids).size || new Set(linhas.map(chaveDuplicado)).size !== 1) throw new GrupoInvalido();
    const chave = chaveDuplicado(linhas[0]);
    if (e.decisao === "diferentes") {
      await sql`insert into duplicados_ignorados (chave_hash) values (${hmac(chave, CTX_CHAVE)}) on conflict do nothing`;
      return { apagadas: 0, fica: null };
    }
    const fica = qualFica(linhas).id;
    const apagar = linhas.filter((l) => l.id !== fica).map((l) => l.id);
    await sql`insert into transacoes_apagadas (hash) select hash from transacoes where id = any(${apagar}) on conflict do nothing`;
    const r = await sql`delete from transacoes where id = any(${apagar})`;
    return { apagadas: r.count, fica };
  });
}
