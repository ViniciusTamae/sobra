import "server-only";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, decifrar, hmac } from "@/lib/crypto";
import { normalizarDescricao } from "@/lib/parse/normalize";

export type Regra = { id: number; padrao: string; categoriaId: number };

const CTX_PADRAO = "regras.padrao";
const CTX_PADRAO_HASH = "regras.padrao_hash";

/**
 * Regras de partida (padrão em MAIÚSCULAS → nome da categoria do seed).
 * Como os padrões são cifrados, quem grava é o app (na primeira importação), não o seed.sql.
 * Comparação por palavra inteira: "MERCADO" não pega "SUPERMERCADO" (por isso os dois estão aqui).
 */
export const REGRAS_INICIAIS: ReadonlyArray<readonly [string, string]> = [
  ["IFOOD", "Delivery"], ["99FOOD", "Delivery"], ["RAPPI", "Delivery"], ["UBER EATS", "Delivery"], ["ZE DELIVERY", "Delivery"],
  ["UBER", "Transporte"], ["99APP", "Transporte"], ["99 POP", "Transporte"], ["POSTO", "Transporte"], ["AUTO POS", "Transporte"],
  ["SHELL", "Transporte"], ["IPIRANGA", "Transporte"], ["PETROBRAS", "Transporte"], ["SEM PARAR", "Transporte"], ["ESTAPAR", "Transporte"],
  ["NETFLIX", "Assinaturas"], ["NETFLIX.COM", "Assinaturas"], ["SPOTIFY", "Assinaturas"], ["AMAZON PRIME", "Assinaturas"],
  ["PRIME VIDEO", "Assinaturas"], ["DISNEY", "Assinaturas"], ["YOUTUBE", "Assinaturas"], ["GOOGLE ONE", "Assinaturas"],
  ["APPLE.COM", "Assinaturas"], ["GLOBOPLAY", "Assinaturas"], ["DEEZER", "Assinaturas"],
  ["FIAP", "Educação"], ["ALURA", "Educação"], ["UDEMY", "Educação"],
  ["SUPERMERCADO", "Mercado"], ["MERCADO", "Mercado"], ["ASSAI", "Mercado"], ["ATACADAO", "Mercado"], ["CARREFOUR", "Mercado"],
  ["PAO DE ACUCAR", "Mercado"], ["HORTIFRUTI", "Mercado"],
  ["DROGASIL", "Saúde"], ["DROGA RAIA", "Saúde"], ["DROGARIA", "Saúde"], ["FARMACIA", "Saúde"], ["PAGUE MENOS", "Saúde"],
  ["ALUGUEL", "Moradia"], ["CONDOMINIO", "Moradia"],
  ["SIMPLES NACIONAL", "Impostos PJ"], ["DAS SIMPLES", "Impostos PJ"],
];

/** A descrição (normalizada) contém o padrão como palavra inteira? */
export function contemPadrao(descricaoNormalizada: string, padrao: string): boolean {
  return regex(padrao).test(descricaoNormalizada);
}

function regex(padrao: string) {
  const esc = padrao.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Z0-9])${esc}($|[^A-Z0-9])`);
}

/** Primeira regra que casa, testando dos padrões mais longos para os mais curtos ("UBER EATS" antes de "UBER"). */
export function categorizarPorRegras(descricaoNormalizada: string, regras: Regra[]): number | null {
  const ordenadas = [...regras].sort((a, b) => b.padrao.length - a.padrao.length);
  return ordenadas.find((r) => regex(r.padrao).test(descricaoNormalizada))?.categoriaId ?? null;
}

export async function carregarRegras(sql: postgres.Sql = db()): Promise<Regra[]> {
  const linhas = await sql<{ id: number; padrao_cifrado: string; categoria_id: number }[]>`
    select id, padrao_cifrado, categoria_id from regras`;
  return linhas.map((l) => ({ id: l.id, padrao: decifrar(l.padrao_cifrado, CTX_PADRAO), categoriaId: l.categoria_id }));
}

/** Regras iniciais em memória (para a prévia, que não grava nada). */
export async function regrasIniciais(sql: postgres.Sql = db()): Promise<Regra[]> {
  const cats = await sql<{ id: number; nome: string }[]>`select id, nome from categorias`;
  const porNome = new Map(cats.map((c) => [c.nome, c.id]));
  return REGRAS_INICIAIS.flatMap(([padrao, nome], i) => {
    const categoriaId = porNome.get(nome);
    return categoriaId ? [{ id: -(i + 1), padrao: normalizarDescricao(padrao), categoriaId }] : [];
  });
}

/** Regras do banco; se ainda não houver nenhuma, as iniciais (gravando-as quando `gravar`). */
export async function regrasEmUso(sql: postgres.Sql = db(), gravar = false): Promise<Regra[]> {
  const atuais = await carregarRegras(sql);
  if (atuais.length > 0) return atuais;
  const iniciais = await regrasIniciais(sql);
  if (!gravar) return iniciais;
  for (const r of iniciais) {
    await sql`
      insert into regras (padrao_cifrado, padrao_hash, categoria_id)
      values (${cifrar(r.padrao, CTX_PADRAO)}, ${hmac(r.padrao, CTX_PADRAO_HASH)}, ${r.categoriaId})
      on conflict (padrao_hash) do nothing`;
  }
  return carregarRegras(sql);
}

export type RegraDetalhada = Regra & { categoriaNome: string; categoriaCor: string; criadoEm: string };

/** Todas as regras, das mais novas para as mais antigas, com o padrão decifrado. */
export async function listarRegras(): Promise<RegraDetalhada[]> {
  const linhas = await db()<{ id: number; padrao_cifrado: string; categoria_id: number; nome: string; cor: string; criado_em: Date }[]>`
    select r.id, r.padrao_cifrado, r.categoria_id, c.nome, c.cor, r.criado_em
      from regras r join categorias c on c.id = r.categoria_id
     order by r.criado_em desc, r.id desc`;
  return linhas.map((l) => ({
    id: l.id,
    padrao: decifrar(l.padrao_cifrado, CTX_PADRAO),
    categoriaId: l.categoria_id,
    categoriaNome: l.nome,
    categoriaCor: l.cor,
    criadoEm: l.criado_em.toISOString(),
  }));
}

export async function excluirRegra(id: number): Promise<boolean> {
  return (await db()`delete from regras where id = ${id}`).count === 1;
}

/**
 * Cria (ou atualiza) a regra "contém PADRÃO → categoria". Se ainda não houver regras, grava antes as iniciais.
 * Devolve o id da regra.
 */
export async function salvarRegra(padrao: string, categoriaId: number, sql: postgres.Sql = db()): Promise<number> {
  await regrasEmUso(sql, true);
  const [r] = await sql<{ id: number }[]>`
    insert into regras (padrao_cifrado, padrao_hash, categoria_id)
    values (${cifrar(padrao, CTX_PADRAO)}, ${hmac(padrao, CTX_PADRAO_HASH)}, ${categoriaId})
    on conflict (padrao_hash) do update set categoria_id = excluded.categoria_id, criado_em = now()
    returning id`;
  return r.id;
}
