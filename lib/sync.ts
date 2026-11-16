import "server-only";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, cifrarCentavos, decifrarCentavos, hmac } from "@/lib/crypto";
import type { SaldoConta } from "@/lib/contas";
import { hojeSP } from "@/lib/format";
import { chavesDeduplicacao } from "@/lib/parse/hash";
import { gravarImportacaoEm } from "@/lib/importar";
import { contarDuplicados } from "@/lib/duplicados-db";
import { categorizarComIA } from "@/lib/categorize";
import { centavosDe, converterTransacoes, diaDoVencimento, diasAntes, nomeDoBanco, tipoDaConta, vencimentoDaCompra, type TransacaoSincronizada } from "@/lib/pluggy-mapa";
import { ErroPluggy, idsDosItens, lerContas, lerFaturas, lerItem, lerTransacoes, pluggyConfigurado, type ItemPluggy } from "@/lib/pluggy";

/**
 * Sincronização (Parte 6): Meu Pluggy → o mesmo pipeline do import (lib/importar.ts).
 *
 * - Um item do Meu Pluggy por banco (PLUGGY_ITEM_ID, separados por vírgula); cada conta do Pluggy vira
 *   uma conta do app ("Itaú conta"), ligada pelo HMAC do id. Lê os últimos JANELA_DIAS dias; cada conta
 *   (corrente e cartão), na 1ª vez, o histórico inteiro (HISTORICO_DIAS).
 * - Pix/TED entre contas suas (mesmo CPF dos dois lados) fica fora dos totais (entre_contas).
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
  /** Grupos de possíveis duplicados esperando conferência (em todo o banco). */
  duplicados?: number;
};

type Lote = {
  contaId: number;
  tipo: "cartao" | "conta";
  transacoes: TransacaoSincronizada[];
  vencimentoAberta: string | null;
  /** Cartão: dia do vencimento (gravado em contas.dia_vencimento para o texto da fatura de cada mês). */
  diaVencimento: number | null;
  /** Começo do que foi lido (30 dias, ou o histórico inteiro na 1ª vez da conta corrente). */
  desde: string;
  /** O item leu tudo certo: dá para apagar o que o Pluggy apagou. */
  podeRemover: boolean;
  historicoCompleto: boolean;
  /** Cartão: parcelas com data futura (ainda não são gasto; vão para `compromissos`). */
  futuras: TransacaoSincronizada[];
  /** Conta corrente: saldo informado pelo banco (centavos) e quando o banco foi lido. */
  saldo: { centavos: number; em: string } | null;
};

/** Histórico que a conta corrente busca na primeira vez ("tudo" que o Open Finance costuma guardar). */
export const HISTORICO_DIAS = 365;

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

type ContaDoApp = { id: number; historicoCompleto: boolean };

/**
 * Conta do app que corresponde à conta do Pluggy (pelo HMAC do id). Na 1ª vez: liga a uma conta
 * já existente do mesmo banco e tipo (ex.: "Nubank conta" que veio dos arquivos) ou cria "Itaú conta".
 */
async function contaDoApp(pluggyId: string, banco: string, tipo: "cartao" | "conta"): Promise<ContaDoApp> {
  const hash = hmac(`pluggy-conta|${pluggyId}`, "contas.pluggy");
  return db().begin(async (tx) => {
    const sql = tx as unknown as postgres.Sql;
    await sql`select pg_advisory_xact_lock(hashtext('sobra.contas'))`;
    const ler = async () =>
      (await sql<{ id: number; historico_completo: boolean }[]>`select id, historico_completo from contas where pluggy_hash = ${hash}`)[0];
    let c = await ler();
    if (!c) {
      const r = await sql`
        update contas set pluggy_hash = ${hash}
         where id = (select id from contas where banco = ${banco} and tipo = ${tipo} and pluggy_hash is null and nome <> 'Dinheiro' order by id limit 1)`;
      if (r.count === 0) {
        await sql`insert into contas (nome, tipo, banco, pluggy_hash) values (${`${banco} ${tipo === "cartao" ? "cartão" : "conta"}`}, ${tipo}, ${banco}, ${hash})`;
      }
      c = await ler();
    }
    return { id: c.id, historicoCompleto: c.historico_completo };
  });
}

/** Busca no Pluggy (fora da transação de gravação: rede lenta não segura o banco). */
async function buscar() {
  const lotes: Lote[] = [];
  let reconectar: string | null = null;
  let atualizado: string | null = null;
  let consentimento: string | null = null;
  const hoje = hojeSP();

  for (const itemId of idsDosItens()) {
    const item = await lerItem(itemId);
    atualizado = maisRecente(atualizado, item.lastUpdatedAt ?? null);
    consentimento = maisAntigo(consentimento, item.consentExpiresAt ?? null);
    const pedido = itemPedeReconexao(item);
    if (pedido) {
      reconectar ??= pedido;
      continue; // com o consentimento vencido o Pluggy devolve vazio: não lê nem apaga nada deste banco
    }
    const contas = await lerContas(itemId);
    // Cada item do Meu Pluggy é um banco: o nome vem da conta corrente (o cartão às vezes só diz "platinum").
    const banco =
      nomeDoBanco(...contas.filter((c) => c.type === "BANK").flatMap((c) => [c.name, c.marketingName])) ??
      nomeDoBanco(...contas.flatMap((c) => [c.name, c.marketingName])) ??
      "Banco";
    for (const conta of contas) {
      const tipo = tipoDaConta(conta);
      if (!tipo) continue;
      const doApp = await contaDoApp(conta.id, banco, tipo);
      // 1ª vez de cada conta (corrente e cartão): o histórico inteiro; depois, 30 dias.
      const historicoCompleto = !doApp.historicoCompleto;
      const desde = diasAntes(hoje, historicoCompleto ? HISTORICO_DIAS : JANELA_DIAS);
      const [lista, faturas] = await Promise.all([lerTransacoes(conta.id, desde), tipo === "cartao" ? lerFaturas(conta.id) : Promise.resolve([])]);
      const dia = tipo === "cartao" ? diaDoVencimento(conta.creditData?.balanceDueDate, faturas) : null;
      // Fatura aberta hoje (o mês dela fica "provisório" até fechar)
      const vencimentoAberta = dia ? vencimentoDaCompra(hoje, dia) : null;
      // Parcelas futuras (o Pluggy já manda as que ainda vão ser cobradas) só entram quando chegar a data delas.
      const convertidas = converterTransacoes(lista, tipo, faturas, dia);
      const transacoes = convertidas.filter((t) => t.data <= hoje);
      const futuras = tipo === "cartao" ? convertidas.filter((t) => t.data > hoje && t.valorCentavos < 0 && !t.ignorarNoTotal) : [];
      const saldo =
        tipo === "conta" && typeof conta.balance === "number" && Number.isFinite(conta.balance)
          ? { centavos: centavosDe(conta.balance), em: item.lastUpdatedAt ?? new Date().toISOString() }
          : null;
      lotes.push({ contaId: doApp.id, tipo, transacoes, vencimentoAberta, diaVencimento: dia, desde, podeRemover: itemLeuTudo(item), historicoCompleto, saldo, futuras });
    }
  }
  return { lotes, reconectar, atualizado, consentimento };
}

const maisRecente = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const maisAntigo = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

async function gravar(sql: postgres.Sql, lotes: Lote[]) {
  await sql`select pg_advisory_xact_lock(hashtext('sobra.sync'))`; // cron e "Sincronizar agora" juntos: um espera o outro
  let inseridas = 0;
  let removidas = 0;
  const importacoes: number[] = [];

  for (const lote of lotes) {
    if (lote.saldo) {
      await sql`update contas set saldo_cifrado = ${cifrarCentavos(lote.saldo.centavos, "contas.saldo")}, saldo_em = ${lote.saldo.em} where id = ${lote.contaId}`;
    }
    if (lote.diaVencimento) await sql`update contas set dia_vencimento = ${lote.diaVencimento} where id = ${lote.contaId}`;
    if (lote.vencimentoAberta) {
      // A fatura que estava aberta no sync anterior já fechou: o mês dela deixa de ser provisório.
      await sql`update importacoes set fatura_aberta = false where formato = 'pluggy' and conta_id = ${lote.contaId} and vencimento < ${lote.vencimentoAberta}`;
    }
    if (lote.transacoes.length > 0) {
      const r = await gravarImportacaoEm(sql, {
        arquivo: ARQUIVO,
        tipo: lote.tipo,
        contaId: lote.contaId,
        formato: "pluggy",
        faturaAberta: Boolean(lote.vencimentoAberta),
        ...(lote.vencimentoAberta ? { vencimento: lote.vencimentoAberta } : {}),
        transacoes: lote.transacoes,
      });
      if (r.inseridas === 0) await sql`delete from importacoes where id = ${r.importacaoId}`; // nada novo: não polui a lista
      else importacoes.push(r.importacaoId);
      inseridas += r.inseridas;
    }
    if (lote.tipo === "cartao" && lote.podeRemover) {
      // Parcelas futuras: troca tudo da conta pelo que o banco informa agora
      await sql`delete from compromissos where conta_id = ${lote.contaId}`;
      for (const f of lote.futuras) {
        await sql`
          insert into compromissos (conta_id, data, mes_referencia, descricao_cifrada, valor_cifrado)
          values (${lote.contaId}, ${f.data}, ${f.mesReferencia}, ${cifrar(f.descricaoOriginal, "compromissos.descricao")}, ${cifrarCentavos(f.valorCentavos, "compromissos.valor")})`;
      }
    }
    if (lote.podeRemover) {
      const hashes = chavesDeduplicacao(lote.transacoes, lote.contaId).map((k) => hmac(k, "transacoes.hash"));
      const r = await sql`
        delete from transacoes t using importacoes i
         where i.id = t.importacao_id and t.conta_id = ${lote.contaId} and i.formato = 'pluggy'
           and t.data >= ${diasAntes(lote.desde, -MARGEM_REMOCAO_DIAS)} and not (t.hash = any(${hashes}))`;
      removidas += r.count;
      if (lote.historicoCompleto) await sql`update contas set historico_completo = true where id = ${lote.contaId}`;
    }
  }
  // Importações do sync que ficaram sem nenhuma linha
  await sql`delete from importacoes i where i.formato = 'pluggy' and not exists (select 1 from transacoes t where t.importacao_id = i.id)`;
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
    const g = await db().begin((tx) => gravar(tx as unknown as postgres.Sql, b.lotes));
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
  return r.situacao === "erro" || r.situacao === "desligada" ? r : { ...r, duplicados: await contarDuplicados() };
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
  /** Bancos ligados ao Pluggy e o que vem de cada um ("conta", "cartão"). */
  bancos: { banco: string; tipos: ("cartao" | "conta")[] }[];
};

/** O que o painel de Ajustes mostra. */
export async function estadoSync(): Promise<EstadoSync> {
  const sql = db();
  const [[u], [ok], [item], bancos] = await Promise.all([
    sql<{ iniciado_em: Date; situacao: Situacao; inseridas: number; erro: string | null }[]>`
      select iniciado_em, situacao, inseridas, erro from sincronizacoes order by iniciado_em desc, id desc limit 1`,
    sql<{ iniciado_em: Date; inseridas: number }[]>`
      select iniciado_em, inseridas from sincronizacoes where situacao = 'ok' order by iniciado_em desc, id desc limit 1`,
    sql<{ consentimento_ate: Date | null; atualizado_no_banco_em: Date | null }[]>`
      select consentimento_ate, atualizado_no_banco_em from sincronizacoes
       where consentimento_ate is not null or atualizado_no_banco_em is not null
       order by iniciado_em desc, id desc limit 1`,
    sql<{ banco: string; tipos: ("cartao" | "conta")[] }[]>`
      select coalesce(banco, nome) as banco, array_agg(tipo order by tipo desc) as tipos
        from contas where pluggy_hash is not null group by 1 order by 1`,
  ]);
  return {
    configurada: pluggyConfigurado(),
    ultima: u ? { em: u.iniciado_em.toISOString(), situacao: u.situacao, inseridas: u.inseridas, erro: u.erro } : null,
    ultimaOk: ok ? { em: ok.iniciado_em.toISOString(), inseridas: ok.inseridas } : null,
    consentimentoAte: item?.consentimento_ate?.toISOString() ?? null,
    atualizadoNoBancoEm: item?.atualizado_no_banco_em?.toISOString() ?? null,
    bancos: bancos.map((b) => ({ banco: b.banco, tipos: b.tipos })),
  };
}

/** Saldo de cada conta corrente sincronizada (para o bloco "Nas suas contas" do Mês), por nome do banco. */
export async function saldosDasContas(): Promise<SaldoConta[]> {
  const r = await db()<{ banco: string; saldo_cifrado: string | null; saldo_em: Date | null }[]>`
    select banco, saldo_cifrado, saldo_em from contas
     where tipo = 'conta' and pluggy_hash is not null and banco is not null order by banco`;
  return r.map((c) => ({
    banco: c.banco,
    saldoCentavos: c.saldo_cifrado ? decifrarCentavos(c.saldo_cifrado, "contas.saldo") : null,
    saldoEm: c.saldo_em?.toISOString() ?? null,
  }));
}

/** Parcelas futuras que o banco informou (para "Próximos meses"), positivas. */
export async function parcelasDoBanco(): Promise<{ mes: string; centavos: number }[]> {
  const r = await db()<{ mes_referencia: string; valor_cifrado: string }[]>`select mes_referencia, valor_cifrado from compromissos`;
  return r.map((c) => ({ mes: c.mes_referencia, centavos: -decifrarCentavos(c.valor_cifrado, "compromissos.valor") }));
}
