import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { alterarConfiguracoes, lerConfiguracoes, ReservaEmPosicoes } from "@/lib/configuracoes";
import {
  ajustarSaldo,
  aplicarPosicao,
  criarPosicao,
  editarPosicao,
  excluirPosicao,
  listarPosicoes,
  OperacaoInvalida,
  PosicaoComSaldo,
  PosicaoNaoEncontrada,
  registrarAporte,
} from "@/lib/reserva-db";
import { lerReserva } from "@/lib/reserva-tela";
import { db } from "@/lib/db";
import { hojeSP } from "@/lib/format";

// Valores fictícios.
const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });
const HOJE = hojeSP();

const dia = (n: number) => {
  const d = new Date(`${HOJE}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const extrato = (linhas: [string, number, string][], prefixo: string): EntradaImportacao => ({
  arquivo: "conta.csv",
  tipo: "conta",
  formato: "csv",
  faturaAberta: false,
  transacoes: linhas.map(([data, reais, desc], i) => ({
    data,
    descricaoOriginal: desc,
    valorCentavos: Math.round(reais * 100),
    idExterno: `${prefixo}-${i}`,
    ignorarNoTotal: /RDB/i.test(desc),
  })),
});

async function limpar() {
  await admin`truncate transacoes, importacoes, regras, fixos, reserva_posicoes, reserva_movimentos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
}

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});
beforeEach(limpar);
afterAll(async () => {
  await limpar();
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

const saldo = async (id: number) => (await listarPosicoes()).find((p) => p.id === id)!.saldoCentavos;

describe("aplicações da reserva", () => {
  it("criar: grava cifrado, a primeira aplicada recebe o extrato e o guardado do app passa a ser a soma", async () => {
    const a = (await criarPosicao({ nome: "Caixinha Exemplo", instituicao: "Banco Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 250000 }))!;
    const b = (await criarPosicao({ nome: "Dinheiro parado", instituicao: "Conta corrente", liquidez: "imediata", status: "a_aplicar", saldoCentavos: 400000 }))!;

    const linhas = await admin`select * from reserva_posicoes order by id`;
    expect(JSON.stringify(linhas)).not.toMatch(/Caixinha|Exemplo|parado|250000|400000/);
    expect(linhas[0].saldo_cifrado).toMatch(/^v1\./);
    expect(linhas.map((l) => [l.recebe_extrato, l.cor, l.liquidez])).toEqual([
      [true, "#4E7D4D", "imediata"],
      [false, "#2E5EAA", "conta_corrente"], // "a aplicar" fica sempre na conta corrente
    ]);
    const movs = await admin`select tipo, valor_cifrado from reserva_movimentos order by id`;
    expect(movs.map((m) => m.tipo)).toEqual(["ajuste", "ajuste"]);
    expect(JSON.stringify(movs)).not.toMatch(/250000/);

    expect(await listarPosicoes()).toMatchObject([
      { id: a, nome: "Caixinha Exemplo", instituicao: "Banco Exemplo", status: "aplicado", saldoCentavos: 250000, recebeExtrato: true },
      { id: b, nome: "Dinheiro parado", status: "a_aplicar", saldoCentavos: 400000, recebeExtrato: false },
    ]);
    expect(await lerConfiguracoes()).toMatchObject({ usaPosicoes: true, reservaAtualCentavos: 650000 });
    // O valor guardado antigo não se edita mais pela configuração
    await expect(alterarConfiguracoes({ reservaAtualCentavos: 1 })).rejects.toBeInstanceOf(ReservaEmPosicoes);
  });

  it("aporte soma no saldo e grava o movimento; valor ≤ 0 e posição inexistente falham", async () => {
    const a = (await criarPosicao({ nome: "Tesouro Exemplo", liquidez: "d1", status: "aplicado", saldoCentavos: 100000 }))!;
    await registrarAporte({ posicaoId: a, valorCentavos: 10000, data: HOJE });
    expect(await saldo(a)).toBe(110000);
    expect((await admin`select tipo, to_char(data, 'YYYY-MM-DD') as data from reserva_movimentos order by id`).at(-1)).toEqual({ tipo: "aporte", data: HOJE });

    await expect(registrarAporte({ posicaoId: a, valorCentavos: 0, data: HOJE })).rejects.toThrow();
    await expect(registrarAporte({ posicaoId: a, valorCentavos: -5, data: HOJE })).rejects.toThrow();
    await expect(registrarAporte({ posicaoId: 999, valorCentavos: 100, data: HOJE })).rejects.toBeInstanceOf(PosicaoNaoEncontrada);
    expect(await saldo(a)).toBe(110000);
  });

  it("ajuste grava a diferença e troca o saldo", async () => {
    const a = (await criarPosicao({ nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 100000 }))!;
    await ajustarSaldo(a, { saldoCentavos: 101234, data: HOJE });
    expect(await saldo(a)).toBe(101234);
    expect(await admin`select tipo from reserva_movimentos order by id`).toHaveLength(2);
  });

  it("marcar como aplicado: zera a origem e soma no destino; só de 'a aplicar' para aplicada", async () => {
    const destino = (await criarPosicao({ nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 100000 }))!;
    const origem = (await criarPosicao({ nome: "Dinheiro parado", liquidez: "conta_corrente", status: "a_aplicar", saldoCentavos: 300000 }))!;
    const outra = (await criarPosicao({ nome: "Tesouro Exemplo", liquidez: "d1", status: "aplicado", saldoCentavos: 0 }))!;

    await expect(aplicarPosicao(destino, { destinoId: outra, data: HOJE })).rejects.toBeInstanceOf(OperacaoInvalida);
    await expect(aplicarPosicao(origem, { destinoId: origem, data: HOJE })).rejects.toBeInstanceOf(OperacaoInvalida);

    await aplicarPosicao(origem, { destinoId: destino, data: HOJE });
    expect([await saldo(origem), await saldo(destino)]).toEqual([0, 400000]);
    expect((await admin`select tipo from reserva_movimentos where tipo = 'transferencia'`).length).toBe(2);
    expect((await lerConfiguracoes()).reservaAtualCentavos).toBe(400000);
  });

  it("excluir só com saldo zero", async () => {
    const a = (await criarPosicao({ nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 5000 }))!;
    await expect(excluirPosicao(a)).rejects.toBeInstanceOf(PosicaoComSaldo);
    await ajustarSaldo(a, { saldoCentavos: 0, data: HOJE });
    await excluirPosicao(a);
    expect(await listarPosicoes()).toEqual([]);
    expect(await admin`select * from reserva_movimentos`).toEqual([]); // cascade
    await expect(excluirPosicao(a)).rejects.toBeInstanceOf(PosicaoNaoEncontrada);
  });

  it("excluir com saldo só de propósito: o valor sai da reserva", async () => {
    const a = (await criarPosicao({ nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 5000 }))!;
    const b = (await criarPosicao({ nome: "Tesouro Exemplo", liquidez: "d1", status: "aplicado", saldoCentavos: 7000 }))!;
    await expect(excluirPosicao(a)).rejects.toBeInstanceOf(PosicaoComSaldo);
    await excluirPosicao(a, { mesmoComSaldo: true });
    expect((await listarPosicoes()).map((p) => p.id)).toEqual([b]);
    expect((await lerConfiguracoes()).reservaAtualCentavos).toBe(7000);
  });

  it("a aplicação que recebe o extrato soma aplicações e subtrai resgates depois do ponto dela; só uma recebe", async () => {
    await importar(extrato([[dia(-9), -700, "Aplicação RDB"]], "antes")); // antes do ponto: já está no saldo informado
    const a = (await criarPosicao({ nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 100000 }))!;
    const b = (await criarPosicao({ nome: "Tesouro Exemplo", liquidez: "d1", status: "aplicado", saldoCentavos: 50000 }))!;
    await admin`update reserva_posicoes set extrato_desde = ${dia(-5)} where id = ${a}`;
    await importar(extrato([[dia(-3), -300, "Aplicação RDB"], [dia(-2), 100, "Resgate RDB"], [dia(-2), -80, "Compra no débito - PADARIA"]], "depois"));
    expect(await saldo(a)).toBe(100000 + 30000 - 10000);
    expect(await saldo(b)).toBe(50000);

    // Passar o extrato para B: A congela no valor de hoje; B só conta daqui para frente
    await editarPosicao(b, { recebeExtrato: true });
    await importar(extrato([[dia(1), -200, "Aplicação RDB"]], "novo"));
    expect((await listarPosicoes()).map((p) => [p.id, p.recebeExtrato, p.saldoCentavos])).toEqual([
      [a, false, 120000],
      [b, true, 70000],
    ]);

    // "A aplicar" não recebe extrato
    const c = (await criarPosicao({ nome: "Dinheiro parado", liquidez: "conta_corrente", status: "a_aplicar", saldoCentavos: 1 }))!;
    await expect(editarPosicao(c, { recebeExtrato: true })).rejects.toBeInstanceOf(OperacaoInvalida);
  });
});

describe("tela Reserva", () => {
  it("traz a reserva automática antiga como uma aplicação, uma vez só, sem mudar o total", async () => {
    await alterarConfiguracoes({ reservaAtualCentavos: 500000 });
    await importar(extrato([[dia(1), -1000, "Aplicação RDB"]], "depois"));
    expect((await lerConfiguracoes()).reservaAtualCentavos).toBe(600000);

    const [r1, r2] = await Promise.all([lerReserva(), lerReserva()]);
    expect(r1.guardadoCentavos).toBe(600000);
    expect(r2.guardadoCentavos).toBe(600000);
    expect(await listarPosicoes()).toMatchObject([{ nome: "Reserva", status: "aplicado", recebeExtrato: true, saldoCentavos: 600000 }]);
    expect(await lerConfiguracoes()).toMatchObject({ usaPosicoes: true, reservaAtualCentavos: 600000 });
  });

  it("não traz a reserva antiga de novo se já existe alguma aplicação", async () => {
    await criarPosicao({ nome: "Caixinha Exemplo", liquidez: "imediata", status: "aplicado", saldoCentavos: 1000 });
    await admin`update configuracoes set valor_cifrado = null`; // a marca some, mas a aplicação continua lá
    await alterarConfiguracoes({ reservaAtualCentavos: 500000 });
    await lerReserva();
    expect((await listarPosicoes()).map((p) => p.nome)).toEqual(["Caixinha Exemplo"]);
  });

  it("meta digitada: gravada cifrada, vale na tela Reserva e no Mês; null volta ao automático", async () => {
    await alterarConfiguracoes({ metaReservaCentavos: 2000000 });
    expect((await lerConfiguracoes()).metaReservaCentavos).toBe(2000000);
    const [l] = await admin`select valor_cifrado from configuracoes where chave = 'meta_reserva_centavos'`;
    expect(l.valor_cifrado).toMatch(/^v1\./);
    expect(l.valor_cifrado).not.toContain("2000000");
    expect(await lerReserva("2026-11")).toMatchObject({ metaCentavos: 2000000, metaDigitada: true });

    await alterarConfiguracoes({ metaReservaCentavos: null });
    expect((await lerConfiguracoes()).metaReservaCentavos).toBeNull();
    expect(await lerReserva("2026-11")).toMatchObject({ metaDigitada: false });
  });

  it("sem nada guardado: não cria aplicação", async () => {
    const r = await lerReserva();
    expect(r).toMatchObject({ guardadoCentavos: 0, posicoes: [], pctMeta: 0 });
    expect((await lerConfiguracoes()).usaPosicoes).toBe(false);
  });

  it("ritmo = média da sobra dos 3 últimos meses fechados", async () => {
    await importar(
      extrato(
        [
          ["2026-07-05", 1000, "Salário Exemplo"],
          ["2026-08-05", 3000, "Salário Exemplo"],
          ["2026-09-05", 2000, "Salário Exemplo"],
          ["2026-10-05", 1000, "Salário Exemplo"],
          ["2026-11-05", 9000, "Salário Exemplo"],
        ],
        "ritmo",
      ),
    );
    const r = await lerReserva("2026-11");
    expect(r.ritmoMensalCentavos).toBe(200000); // (3000 + 2000 + 1000) / 3, novembro fora
  });
});
