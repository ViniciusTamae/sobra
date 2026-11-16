import "server-only";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { hmac } from "@/lib/crypto";
import { hojeSP } from "@/lib/format";
import { chavesDeduplicacao } from "@/lib/parse/hash";
import { gravarImportacaoEm } from "@/lib/importar";
import { categorizarComIA } from "@/lib/categorize";
import { converterTransacoes, dataSP, diasAntes, tipoDaConta, type TransacaoSincronizada } from "@/lib/pluggy-mapa";
import { ErroPluggy, idsDosItens, lerContas, lerFaturas, lerItem, lerTransacoes, pluggyConfigurado, type ItemPluggy } from "@/lib/pluggy";

/**
 * Sincronização (Parte 6): Meu Pluggy → o mesmo pipeline do import (lib/importar.ts).
 *
 * - Lê os últimos JANELA_DIAS dias de cada conta (cartão e conta corrente) dos itens em PLUGGY_ITEM_ID.
 * - Não duplica: id do Pluggy (hash) + casamento com o que veio por arquivo (mesmo valor, data a até 1 dia).
 * - Compra pendente que o Pluggy apagou (ele recria com outro id quando muda valor/data) sai daqui também,
 *   mas só as linhas que vieram do sync, só dentro da janela e só quando o item leu tudo certo.
 * - Consentimento vencido/revogado vira "reconectar" (aviso em Ajustes), nunca erro 500.
 * - Grava uma linha em `sincronizacoes` a cada execução (só datas, contagens e códigos).
 */

export const JANELA_DIAS = 30;
/** Margem no começo da janela: perto da borda, o Pluggy pode não devolver a linha e ela não é apagada. */
const MARGEM_REMOCAO_DIAS = 2;
const ARQUIVO = "Sincronização automática";

export type Situacao = "ok" | "erro" | "reconectar" | "desligada";
export type ResultadoSync = {
  situacao: Situacao;
  inseridas: number;
  removidas: number;
  erro: string | null;
  atualizadoNoBancoEm: string | null;
  consentimentoAte: string | null;
};

type Lote = { tipo: "cartao" | "conta"; transacoes: TransacaoSincronizada[]; vencimentoAberta: string | null };

const PRECISA_RECONECTAR = /USER_AUTHORIZATION|INVALID_CREDENTIALS|CONSENT/;

function itemPedeReconexao(item: ItemPluggy): string | null {
  const codigo = item.error?.code ?? item.executionStatus ?? "";
  if (item.status === "LOGIN_ERROR" || item.status === "WAITING_USER_INPUT" || PRECISA_RECONECTAR.test(codigo)) {
    return (item.error?.code || item.executionStatus || item.status).slice(0, 60);
  }
  return null;
}

const itemLeuTudo = (item: ItemPluggy) =>
  item.status === "UPDATED" && (!item.executionStatus || item.executionStatus === "SUCCESS");

/** Busca no Pluggy (fora de transação: rede lenta não segura o banco). */
async function buscar() {
  const lotes: Lote[] = [];
  let leuTudo = true;
  let reconectar: string | null = null;
  let atualizado: string | null = null;
  let consentimento: string | null = null;
  const desde = diasAntes(hojeSP(), JANELA_DIAS);

  for (const itemId of idsDosItens()) {
    const item = await lerItem(itemId);
    atualizado = maisRecente(atualizado, item.lastUpdatedAt ?? null);
    consentimento = maisAntigo(consentimento, item.consentExpiresAt ?? null);
    const pedido = itemPedeReconexao(item);
    if (pedido) {
      reconectar ??= pedido;
      leuTudo = false;
      continue; // com o consentimento vencido o Pluggy devolve vazio: não lê nem apaga nada
    }
    if (!itemLeuTudo(item)) leuTudo = false;
    for (const conta of await lerContas(itemId)) {
      const tipo = tipoDaConta(conta);
      if (!tipo) continue;
      const [lista, faturas] = await Promise.all([lerTransacoes(conta.id, desde), tipo === "cartao" ? lerFaturas(conta.id) : Promise.resolve([])]);
      const vencimentoAberta = tipo === "cartao" && conta.creditData?.balanceDueDate ? dataSP(conta.creditData.balanceDueDate) : null;
      lotes.push({ tipo, transacoes: converterTransacoes(lista, tipo, faturas, vencimentoAberta), vencimentoAberta });
    }
  }
  return { lotes, leuTudo, reconectar, atualizado, consentimento, desde };
}

const maisRecente = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const maisAntigo = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

async function gravar(sql: postgres.Sql, lotes: Lote[], desde: string, podeRemover: boolean) {
  await sql`select pg_advisory_xact_lock(hashtext('sobra.sync'))`; // cron e "Sincronizar agora" juntos: um espera o outro
  let inseridas = 0;
  let removidas = 0;
  const importacoes: number[] = [];
  const hashesPorTipo = new Map<"cartao" | "conta", Set<string>>();

  for (const lote of lotes) {
    const [conta] = await sql<{ id: number }[]>`select id from contas where tipo = ${lote.tipo} order by id limit 1`;
    if (!conta) continue;
    const hashes = hashesPorTipo.get(lote.tipo) ?? new Set<string>();
    hashesPorTipo.set(lote.tipo, hashes);
    for (const k of chavesDeduplicacao(lote.transacoes, conta.id)) hashes.add(hmac(k, "transacoes.hash"));

    if (lote.vencimentoAberta) {
      // A fatura que estava aberta no sync anterior já fechou: o mês dela deixa de ser provisório.
      await sql`update importacoes set fatura_aberta = false where formato = 'pluggy' and conta_id = ${conta.id} and vencimento < ${lote.vencimentoAberta}`;
    }
    if (lote.transacoes.length === 0) continue;
    const r = await gravarImportacaoEm(sql, {
      arquivo: ARQUIVO,
      tipo: lote.tipo,
      formato: "pluggy",
      faturaAberta: Boolean(lote.vencimentoAberta),
      ...(lote.vencimentoAberta ? { vencimento: lote.vencimentoAberta } : {}),
      transacoes: lote.transacoes,
    });
    if (r.inseridas === 0) await sql`delete from importacoes where id = ${r.importacaoId}`; // nada novo: não polui a lista
    else importacoes.push(r.importacaoId);
    inseridas += r.inseridas;
  }

  if (podeRemover) {
    const limite = diasAntes(desde, -MARGEM_REMOCAO_DIAS);
    for (const [tipo, hashes] of hashesPorTipo) {
      const r = await sql`
        delete from transacoes t using importacoes i, contas c
         where i.id = t.importacao_id and c.id = t.conta_id and c.tipo = ${tipo}
           and i.formato = 'pluggy' and t.data >= ${limite} and not (t.hash = any(${[...hashes]}))`;
      removidas += r.count;
    }
    // Importações do sync que ficaram sem nenhuma linha
    await sql`delete from importacoes i where i.formato = 'pluggy' and not exists (select 1 from transacoes t where t.importacao_id = i.id)`;
  }
  return { inseridas, removidas, importacoes };
}

async function registrar(origem: "cron" | "manual", r: ResultadoSync) {
  await db()`
    insert into sincronizacoes (origem, situacao, inseridas, removidas, erro, atualizado_no_banco_em, consentimento_ate)
    values (${origem}, ${r.situacao}, ${r.inseridas}, ${r.removidas}, ${r.erro}, ${r.atualizadoNoBancoEm}, ${r.consentimentoAte})`;
}

export async function sincronizar(origem: "cron" | "manual"): Promise<ResultadoSync> {
  const vazio = { inseridas: 0, removidas: 0, erro: null, atualizadoNoBancoEm: null, consentimentoAte: null };
  if (!pluggyConfigurado()) {
    const r: ResultadoSync = { ...vazio, situacao: "desligada" };
    await registrar(origem, r);
    return r;
  }

  let r: ResultadoSync;
  let novas: number[] = [];
  try {
    const b = await buscar();
    const g = await db().begin((tx) => gravar(tx as unknown as postgres.Sql, b.lotes, b.desde, b.leuTudo));
    novas = g.importacoes;
    r = {
      situacao: b.reconectar ? "reconectar" : "ok",
      inseridas: g.inseridas,
      removidas: g.removidas,
      erro: b.reconectar,
      atualizadoNoBancoEm: b.atualizado,
      consentimentoAte: b.consentimento,
    };
  } catch (e) {
    const codigo = e instanceof ErroPluggy ? e.codigo : "interno";
    if (!(e instanceof ErroPluggy)) console.error("sync:", e instanceof Error ? e.message : e);
    r = { ...vazio, situacao: "erro", erro: codigo };
  }
  await registrar(origem, r);
  // Depois de salvo: a IA categoriza o que as regras não pegaram (falhou = fica "sem categoria").
  for (const importacaoId of novas) await categorizarComIA({ importacaoId }).catch(() => null);
  return r;
}

export type EstadoSync = {
  configurada: boolean;
  /** Última execução (pode ter falhado). */
  ultima: { em: string; situacao: Situacao; inseridas: number; erro: string | null } | null;
  /** Último sync que deu certo (a "última sincronização" que importa). */
  ultimaOk: { em: string; inseridas: number } | null;
  /** Do último sync que conseguiu ler o item. */
  consentimentoAte: string | null;
  atualizadoNoBancoEm: string | null;
};

/** O que o painel de Ajustes mostra. */
export async function estadoSync(): Promise<EstadoSync> {
  const sql = db();
  const [[u], [ok], [item]] = await Promise.all([
    sql<{ iniciado_em: Date; situacao: Situacao; inseridas: number; erro: string | null }[]>`
      select iniciado_em, situacao, inseridas, erro from sincronizacoes order by iniciado_em desc, id desc limit 1`,
    sql<{ iniciado_em: Date; inseridas: number }[]>`
      select iniciado_em, inseridas from sincronizacoes where situacao = 'ok' order by iniciado_em desc, id desc limit 1`,
    sql<{ consentimento_ate: Date | null; atualizado_no_banco_em: Date | null }[]>`
      select consentimento_ate, atualizado_no_banco_em from sincronizacoes
       where consentimento_ate is not null or atualizado_no_banco_em is not null
       order by iniciado_em desc, id desc limit 1`,
  ]);
  return {
    configurada: pluggyConfigurado(),
    ultima: u ? { em: u.iniciado_em.toISOString(), situacao: u.situacao, inseridas: u.inseridas, erro: u.erro } : null,
    ultimaOk: ok ? { em: ok.iniciado_em.toISOString(), inseridas: ok.inseridas } : null,
    consentimentoAte: item?.consentimento_ate?.toISOString() ?? null,
    atualizadoNoBancoEm: item?.atualizado_no_banco_em?.toISOString() ?? null,
  };
}
