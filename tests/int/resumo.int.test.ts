import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { alterarConfiguracoes, lerConfiguracoes } from "@/lib/configuracoes";
import { resumoParaTela } from "@/lib/resumo";
import { db } from "@/lib/db";
import { hojeSP } from "@/lib/format";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

function entrada(fixture: string, faturaAberta = false, nome = fixture): EntradaImportacao {
  const r = lerExtrato(nome, readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), "utf8"));
  return { arquivo: nome, tipo: r.tipo, formato: r.formato, faturaAberta, vencimento: r.vencimento, transacoes: r.transacoes };
}

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
});

afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos restart identity cascade`;
  await admin`update configuracoes set valor_cifrado = null`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

describe("resumo do mês com fatura + extrato da conta (fixtures)", () => {
  /*
   * Conta à mão (outubro):
   * entrou: PIX recebido 4.500,00
   * saiu cartão: compras 2.320,23 − estorno 35,00 = 2.285,23
   * saiu conta: aluguel 1.450 + PIX M SILVA 700 + débito 60 = 2.210,00 (pagamento de fatura fora)
   * saiu = 4.495,23 · sobrou = 4,77
   * fixo = Moradia 1.450 + Educação 1.234,56 + Assinaturas (21,90 + 44,90) = 2.751,36 → meta 6× = 16.508,16
   */
  it("bate com a conta à mão e não conta a fatura duas vezes", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    await importar(entrada("nubank-conta-exemplo.csv"));
    const r = await resumoParaTela("2026-10");
    expect(r.totais).toEqual({ entrouCentavos: 450000, saiuCentavos: 449523, sobrouCentavos: 477 });
    expect(r.fixoVsVariavel.fixoCentavos).toBe(275136);
    expect(r.reserva).toMatchObject({ metaCentavos: 1650816, atualCentavos: 0, pct: 0, blocos: 0 });
    expect(r.legenda.reduce((s, f) => s + f.centavos, 0)).toBe(449523);
    expect(r.maioresGastos[0]).toMatchObject({ centavos: 145000 });
    expect(r.provisorio).toBe(false);
  });

  it("só com a fatura: nada entrou e o mês aparece negativo", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    const r = await resumoParaTela("2026-10");
    expect(r.totais).toEqual({ entrouCentavos: 0, saiuCentavos: 228523, sobrouCentavos: -228523 });
  });

  it("fatura aberta deixa o mês provisório; a fatura fechada importada depois tira o selo", async () => {
    await importar(entrada("nubank-exemplo.csv", true));
    expect((await resumoParaTela("2026-10")).provisorio).toBe(true);
    await importar(entrada("nubank-exemplo.csv", false)); // fechada: nada novo, mas cobre o mesmo período
    expect((await resumoParaTela("2026-10")).provisorio).toBe(false);
  });
});

describe("fatura contada no mês do vencimento", () => {
  it("fatura que vence em novembro + extrato de outubro: gastos do cartão em novembro, conta em outubro", async () => {
    await importar(entrada("nubank-exemplo.csv", false, "Nubank_2026-11-06.csv"));
    await importar(entrada("nubank-conta-exemplo.csv"));
    const out = await resumoParaTela("2026-10");
    const nov = await resumoParaTela("2026-11");
    // outubro: só a conta (entrou 4.500, saiu 2.210); novembro: só o cartão (2.285,23)
    expect(out.totais).toEqual({ entrouCentavos: 450000, saiuCentavos: 221000, sobrouCentavos: 229000 });
    expect(nov.totais).toEqual({ entrouCentavos: 0, saiuCentavos: 228523, sobrouCentavos: -228523 });
  });

  it("provisório segue o mês do vencimento", async () => {
    await importar(entrada("nubank-exemplo.csv", true, "Nubank_2026-11-06.csv"));
    expect((await resumoParaTela("2026-11")).provisorio).toBe(true);
    expect((await resumoParaTela("2026-10")).provisorio).toBe(false);
  });
});

describe("configurações (reserva)", () => {
  it("padrão: 6 meses e nada guardado", async () => {
    expect(await lerConfiguracoes()).toMatchObject({ mesesReserva: 6, reservaAtualCentavos: 0, reservaBaseData: null, movimentoReservaCentavos: 0 });
  });

  it("grava cifrado e lê de volta", async () => {
    expect(await alterarConfiguracoes({ reservaAtualCentavos: 1234567 })).toMatchObject({ mesesReserva: 6, reservaAtualCentavos: 1234567, reservaBaseCentavos: 1234567 });
    const bruto = JSON.stringify(await admin`select * from configuracoes`);
    expect(bruto).not.toContain("1234567");
    expect(bruto).toMatch(/"valor_cifrado":"v1\./);
  });

  it("valor cifrado de uma chave não serve para outra", async () => {
    await alterarConfiguracoes({ reservaAtualCentavos: 9 });
    await admin`update configuracoes set valor_cifrado = (select valor_cifrado from configuracoes where chave = 'reserva_atual_centavos') where chave = 'meses_reserva'`;
    await expect(lerConfiguracoes()).rejects.toThrow(/decifrar/);
  });
});

describe("reserva automática (aplicações somam, resgates subtraem)", () => {
  const dia = (n: number) => {
    const d = new Date(`${hojeSP()}T12:00:00Z`);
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
      ignorarNoTotal: /RDB|fatura/i.test(desc),
    })),
  });

  it("o valor informado hoje é o ponto de partida; movimentos depois dele atualizam o guardado", async () => {
    // Antes do ponto de partida (já está dentro do valor informado): não mexe
    await importar(extrato([[dia(-3), -1000, "Aplicação RDB"]], "antes"));
    await alterarConfiguracoes({ reservaAtualCentavos: 1000000 }); // R$ 10.000 hoje
    expect((await lerConfiguracoes()).reservaAtualCentavos).toBe(1000000);

    // Depois: resgate de 3.000 (pagou a fatura) e aplicações de 2.950 + 40
    await importar(
      extrato(
        [
          [dia(1), 3000, "Resgate RDB"],
          [dia(1), -3120.45, "Pagamento de fatura"],
          [dia(2), -2950, "Aplicação RDB"],
          [dia(2), -40, "Aplicação RDB"],
          [dia(2), -50, "Compra no débito - PADARIA"],
        ],
        "depois",
      ),
    );
    const c = await lerConfiguracoes();
    // 10.000 − 3.000 + 2.950 + 40 = 9.990 (pagamento de fatura e padaria não mexem na reserva)
    expect(c).toMatchObject({ reservaAtualCentavos: 999000, reservaBaseCentavos: 1000000, movimentoReservaCentavos: -1000, reservaBaseData: hojeSP() });
    expect((await resumoParaTela(dia(2).slice(0, 7))).reserva.atualCentavos).toBe(999000);
  });

  it("sem ponto de partida, conta desde o começo e nunca fica negativo", async () => {
    await importar(extrato([[dia(-2), -500, "Aplicação RDB"], [dia(-1), 800, "Resgate RDB"]], "sem"));
    expect(await lerConfiguracoes()).toMatchObject({ reservaAtualCentavos: 0, movimentoReservaCentavos: -30000, reservaBaseData: null });
  });
});
