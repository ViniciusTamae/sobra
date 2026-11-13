import "server-only";
import { z } from "zod";
import type postgres from "postgres";
import { db } from "@/lib/db";
import { cifrar, cifrarCentavos, decifrar, decifrarCentavos } from "@/lib/crypto";
import { gravarChave, lerChave } from "@/lib/chaves";
import { ehMovimentoInvestimento } from "@/lib/parse/normalize";
import { hojeSP } from "@/lib/format";
import { CORES_RESERVA, type Liquidez, type Posicao, type StatusPosicao } from "@/lib/reserva";

/**
 * Reserva de emergência no banco: onde está o dinheiro (reserva_posicoes) e o histórico (reserva_movimentos).
 * Nome, instituição e valores são cifrados; por isso aporte, ajuste e transferência fazem a conta aqui,
 * numa transação com a linha travada (select … for update).
 *
 * A posição que "recebe o extrato" soma sozinha as Aplicações e subtrai os Resgates da conta importados
 * depois de `extrato_desde` (mesma regra da reserva automática antiga).
 */

const CTX = {
  nome: "reserva_posicoes.nome",
  instituicao: "reserva_posicoes.instituicao",
  saldo: "reserva_posicoes.saldo",
  movimento: "reserva_movimentos.valor",
} as const;

/** Liga quando a primeira aplicação é criada: o guardado do app passa a vir daqui. */
const CHAVE_USA_POSICOES = "reserva_usa_posicoes";


export class PosicaoNaoEncontrada extends Error {}
export class PosicaoComSaldo extends Error {}
export class OperacaoInvalida extends Error {}

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data no formato AAAA-MM-DD");
const centavos = z.number().int().min(0).max(100_000_000_000);
const texto = (max: number) => z.string().trim().min(1).max(max);
const liquidez = z.enum(["imediata", "d1", "d2_mais", "conta_corrente"]);
const cor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const novaPosicao = z.object({
  nome: texto(60),
  instituicao: z.string().trim().max(60).nullish(),
  liquidez,
  status: z.enum(["aplicado", "a_aplicar"]),
  cor: cor.optional(),
  saldoCentavos: centavos.default(0),
});
export const edicaoPosicao = z
  .object({
    nome: texto(60).optional(),
    instituicao: z.string().trim().max(60).nullish(),
    liquidez: liquidez.optional(),
    cor: cor.optional(),
    ordem: z.number().int().min(0).max(10_000).optional(),
    recebeExtrato: z.boolean().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "Nada para alterar");
export const novoAporte = z.object({ posicaoId: z.number().int().positive(), valorCentavos: centavos.refine((v) => v > 0, "valor deve ser positivo"), data });
export const novoAjuste = z.object({ saldoCentavos: centavos, data });
export const novaAplicacao = z.object({ destinoId: z.number().int().positive(), data });

type Linha = {
  id: number;
  nome_cifrado: string;
  instituicao_cifrada: string | null;
  liquidez: Liquidez;
  status: StatusPosicao;
  cor: string;
  saldo_cifrado: string;
  recebe_extrato: boolean;
  extrato_desde: string | null;
  ordem: number;
};

/** Aplicações (saída da conta → reserva sobe) e resgates (entrada → reserva desce) depois de `desde`. */
export async function movimentoReserva(desde: string | null, sql: postgres.Sql | postgres.TransactionSql = db()): Promise<number> {
  const linhas = await sql<{ descricao_original_cifrada: string; valor_cifrado: string }[]>`
    select t.descricao_original_cifrada, t.valor_cifrado
      from transacoes t join contas c on c.id = t.conta_id
     where t.ignorar_no_total and c.tipo = 'conta' and (${desde}::date is null or t.data > ${desde}::date)`;
  let total = 0;
  for (const l of linhas) {
    if (!ehMovimentoInvestimento(decifrar(l.descricao_original_cifrada, "transacoes.descricao_original"))) continue;
    total -= decifrarCentavos(l.valor_cifrado, "transacoes.valor");
  }
  return total;
}

const colunas = (sql: postgres.Sql | postgres.TransactionSql) =>
  sql`id, nome_cifrado, instituicao_cifrada, liquidez, status, cor, saldo_cifrado, recebe_extrato, to_char(extrato_desde, 'YYYY-MM-DD') as extrato_desde, ordem`;

async function saldoAtual(l: Linha, sql: postgres.Sql | postgres.TransactionSql): Promise<number> {
  const base = decifrarCentavos(l.saldo_cifrado, CTX.saldo);
  return l.recebe_extrato ? base + (await movimentoReserva(l.extrato_desde, sql)) : base;
}

async function paraPosicao(l: Linha, sql: postgres.Sql | postgres.TransactionSql): Promise<Posicao> {
  return {
    id: l.id,
    nome: decifrar(l.nome_cifrado, CTX.nome),
    instituicao: l.instituicao_cifrada ? decifrar(l.instituicao_cifrada, CTX.instituicao) : null,
    liquidez: l.liquidez,
    status: l.status,
    cor: l.cor,
    saldoCentavos: await saldoAtual(l, sql),
    ordem: l.ordem,
    recebeExtrato: l.recebe_extrato,
  };
}

export async function usaPosicoes(): Promise<boolean> {
  return (await lerChave(CHAVE_USA_POSICOES)) === "1";
}

export async function listarPosicoes(): Promise<Posicao[]> {
  const sql = db();
  const linhas = await sql<Linha[]>`select ${colunas(sql)} from reserva_posicoes order by ordem, id`;
  return Promise.all(linhas.map((l) => paraPosicao(l, sql)));
}

/** Guardado = soma das aplicações (saldo negativo conta como zero). */
export async function totalDasPosicoes(): Promise<number> {
  return (await listarPosicoes()).reduce((s, p) => s + Math.max(0, p.saldoCentavos), 0);
}

async function travar(tx: postgres.TransactionSql, id: number): Promise<Linha> {
  const [l] = await tx<Linha[]>`select ${colunas(tx)} from reserva_posicoes where id = ${id} for update`;
  if (!l) throw new PosicaoNaoEncontrada();
  return l;
}

async function movimento(tx: postgres.TransactionSql, posicaoId: number, dia: string, tipo: "aporte" | "ajuste" | "transferencia", valor: number) {
  await tx`insert into reserva_movimentos (posicao_id, data, tipo, valor_cifrado) values (${posicaoId}, ${dia}, ${tipo}, ${cifrarCentavos(valor, CTX.movimento)})`;
}

async function gravarSaldo(tx: postgres.TransactionSql, id: number, saldoBase: number, extratoDesde?: string) {
  if (extratoDesde) {
    await tx`update reserva_posicoes set saldo_cifrado = ${cifrarCentavos(saldoBase, CTX.saldo)}, extrato_desde = ${extratoDesde}, atualizado_em = now() where id = ${id}`;
  } else {
    await tx`update reserva_posicoes set saldo_cifrado = ${cifrarCentavos(saldoBase, CTX.saldo)}, atualizado_em = now() where id = ${id}`;
  }
}

/**
 * Cria uma aplicação. A primeira aplicada vira a que recebe o extrato (se nenhuma recebe ainda).
 * `extratoDesde`: só para trazer a reserva antiga (o ponto de partida dela).
 */
export async function criarPosicao(
  entrada: z.input<typeof novaPosicao>,
  opcoes: { extratoDesde?: string | null; soSeNuncaUsou?: boolean } = {},
): Promise<number | null> {
  const e = novaPosicao.parse(entrada);
  return db().begin(async (tx) => {
    // Uma criação por vez (a migração da reserva antiga não pode rodar duas vezes em paralelo).
    await tx`select pg_advisory_xact_lock(hashtext('sobra.reserva_posicoes'))`;
    if (opcoes.soSeNuncaUsou) {
      const [f] = await tx<{ n: number }[]>`select count(*)::int as n from configuracoes where chave = ${CHAVE_USA_POSICOES} and valor_cifrado is not null`;
      const [p] = await tx<{ n: number }[]>`select count(*)::int as n from reserva_posicoes`;
      if (f.n > 0 || p.n > 0) return null; // já existe aplicação: nunca cria outra "Reserva" por cima
    }
    const existentes = await tx<{ cor: string; recebe_extrato: boolean; ordem: number }[]>`select cor, recebe_extrato, ordem from reserva_posicoes`;
    const usadas = new Set(existentes.map((x) => x.cor.toUpperCase()));
    const corFinal = e.cor ?? CORES_RESERVA.find((c) => !usadas.has(c)) ?? "#A39A8A";
    const recebe = e.status === "aplicado" && !existentes.some((x) => x.recebe_extrato);
    const desde = opcoes.extratoDesde !== undefined ? opcoes.extratoDesde : hojeSP();
    const ordem = existentes.reduce((m, x) => Math.max(m, x.ordem + 1), 0);
    const liq: Liquidez = e.status === "a_aplicar" ? "conta_corrente" : e.liquidez;
    const [{ id }] = await tx<{ id: number }[]>`
      insert into reserva_posicoes (nome_cifrado, instituicao_cifrada, liquidez, status, cor, saldo_cifrado, recebe_extrato, extrato_desde, ordem)
      values (${cifrar(e.nome, CTX.nome)}, ${e.instituicao ? cifrar(e.instituicao, CTX.instituicao) : null}, ${liq}, ${e.status}, ${corFinal},
              ${cifrarCentavos(e.saldoCentavos, CTX.saldo)}, ${recebe}, ${recebe ? desde : null}, ${ordem})
      returning id`;
    if (e.saldoCentavos > 0) await movimento(tx, id, hojeSP(), "ajuste", e.saldoCentavos);
    await gravarChave(CHAVE_USA_POSICOES, "1", tx);
    return id;
  });
}

export async function editarPosicao(id: number, entrada: z.input<typeof edicaoPosicao>): Promise<void> {
  const e = edicaoPosicao.parse(entrada);
  await db().begin(async (tx) => {
    const l = await travar(tx, id);
    if (e.recebeExtrato === true && !l.recebe_extrato) {
      if (l.status !== "aplicado") throw new OperacaoInvalida("só uma aplicação já aplicada recebe o extrato");
      // A outra para de receber: o saldo dela fica congelado no valor de hoje (com o extrato até aqui).
      const [outra] = await tx<Linha[]>`select ${colunas(tx)} from reserva_posicoes where recebe_extrato and id <> ${id} for update`;
      if (outra) {
        const saldo = await saldoAtual(outra, tx);
        await tx`update reserva_posicoes set recebe_extrato = false, extrato_desde = null, saldo_cifrado = ${cifrarCentavos(saldo, CTX.saldo)} where id = ${outra.id}`;
      }
      await tx`update reserva_posicoes set recebe_extrato = true, extrato_desde = ${hojeSP()} where id = ${id}`;
    } else if (e.recebeExtrato === false && l.recebe_extrato) {
      const saldo = await saldoAtual(l, tx);
      await tx`update reserva_posicoes set recebe_extrato = false, extrato_desde = null, saldo_cifrado = ${cifrarCentavos(saldo, CTX.saldo)} where id = ${id}`;
    }
    if (e.nome !== undefined) await tx`update reserva_posicoes set nome_cifrado = ${cifrar(e.nome, CTX.nome)} where id = ${id}`;
    if (e.instituicao !== undefined)
      await tx`update reserva_posicoes set instituicao_cifrada = ${e.instituicao ? cifrar(e.instituicao, CTX.instituicao) : null} where id = ${id}`;
    if (e.liquidez !== undefined && l.status === "aplicado") await tx`update reserva_posicoes set liquidez = ${e.liquidez} where id = ${id}`;
    if (e.cor !== undefined) await tx`update reserva_posicoes set cor = ${e.cor} where id = ${id}`;
    if (e.ordem !== undefined) await tx`update reserva_posicoes set ordem = ${e.ordem} where id = ${id}`;
    await tx`update reserva_posicoes set atualizado_em = now() where id = ${id}`;
  });
}

/**
 * Exclui a aplicação (e o histórico dela). Com saldo, só quando pedido de propósito (`mesmoComSaldo`,
 * depois da confirmação na tela): o valor sai da reserva. Sem isso, 409 — dinheiro não some sem querer.
 */
export async function excluirPosicao(id: number, opcoes: { mesmoComSaldo?: boolean } = {}): Promise<void> {
  await db().begin(async (tx) => {
    const l = await travar(tx, id);
    if (!opcoes.mesmoComSaldo && (await saldoAtual(l, tx)) !== 0) throw new PosicaoComSaldo();
    await tx`delete from reserva_posicoes where id = ${id}`;
  });
}

export async function registrarAporte(entrada: z.input<typeof novoAporte>): Promise<void> {
  const e = novoAporte.parse(entrada);
  await db().begin(async (tx) => {
    const l = await travar(tx, e.posicaoId);
    await gravarSaldo(tx, l.id, decifrarCentavos(l.saldo_cifrado, CTX.saldo) + e.valorCentavos);
    await movimento(tx, l.id, e.data, "aporte", e.valorCentavos);
  });
}

/** Saldo de hoje informado (ex.: rendimento). Na posição que recebe o extrato, recomeça a contar a partir de hoje. */
export async function ajustarSaldo(id: number, entrada: z.input<typeof novoAjuste>): Promise<void> {
  const e = novoAjuste.parse(entrada);
  await db().begin(async (tx) => {
    const l = await travar(tx, id);
    const antes = await saldoAtual(l, tx);
    await gravarSaldo(tx, id, e.saldoCentavos, l.recebe_extrato ? hojeSP() : undefined);
    if (e.saldoCentavos !== antes) await movimento(tx, id, e.data, "ajuste", e.saldoCentavos - antes);
  });
}

/** "Marcar como aplicado": todo o saldo de uma posição "a aplicar" vai para uma aplicação. */
export async function aplicarPosicao(origemId: number, entrada: z.input<typeof novaAplicacao>): Promise<void> {
  const e = novaAplicacao.parse(entrada);
  if (origemId === e.destinoId) throw new OperacaoInvalida("origem e destino iguais");
  await db().begin(async (tx) => {
    // Trava sempre na mesma ordem (menor id primeiro) para não dar deadlock.
    const [a, b] = [origemId, e.destinoId].sort((x, y) => x - y);
    const la = await travar(tx, a);
    const lb = await travar(tx, b);
    const origem = la.id === origemId ? la : lb;
    const destino = la.id === origemId ? lb : la;
    if (origem.status !== "a_aplicar") throw new OperacaoInvalida("a origem precisa estar 'a aplicar'");
    if (destino.status !== "aplicado") throw new OperacaoInvalida("o destino precisa ser uma aplicação");
    const valor = decifrarCentavos(origem.saldo_cifrado, CTX.saldo);
    await gravarSaldo(tx, origem.id, 0);
    await gravarSaldo(tx, destino.id, decifrarCentavos(destino.saldo_cifrado, CTX.saldo) + valor);
    if (valor !== 0) {
      await movimento(tx, origem.id, e.data, "transferencia", -valor);
      await movimento(tx, destino.id, e.data, "transferencia", valor);
    }
  });
}

/**
 * Primeira vez na tela Reserva com a reserva automática antiga em uso: o valor dela vira uma aplicação
 * "Reserva" que recebe o extrato desde o mesmo ponto de partida (o total não muda).
 */
export async function trazerReservaAntiga(baseCentavos: number, baseData: string | null): Promise<void> {
  await criarPosicao(
    { nome: "Reserva", instituicao: null, liquidez: "imediata", status: "aplicado", saldoCentavos: Math.max(0, baseCentavos) },
    { extratoDesde: baseData, soSeNuncaUsou: true },
  );
}
