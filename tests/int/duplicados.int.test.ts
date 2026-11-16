import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { contarDuplicados, decidirDuplicado, GrupoInvalido, listarDuplicados } from "@/lib/duplicados-db";
import { trocarCategoria } from "@/lib/transacoes";
import { db } from "@/lib/db";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

const fatura = (linhas: [string, string, number][], arquivo = "Nubank_2026-11-06.csv"): EntradaImportacao => ({
  arquivo,
  tipo: "cartao",
  formato: "csv",
  faturaAberta: false,
  vencimento: "2026-11-06",
  transacoes: linhas.map(([data, descricaoOriginal, valorCentavos]) => ({ data, descricaoOriginal, valorCentavos, ignorarNoTotal: false })),
});

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});
beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
});
afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

describe("conferir duplicados", () => {
  it("o import avisa; 'apagar a cópia' mantém a sua categoria e a cópia não volta na próxima importação", async () => {
    const e = fatura([
      ["2026-10-30", "Uber *Trip", -1980],
      ["2026-10-30", "Uber *Trip", -1980],
      ["2026-10-29", "Padaria Exemplo", -800],
    ]);
    expect((await importar(e)).duplicados).toBe(1);
    const [g] = await listarDuplicados();
    expect(g.linhas).toHaveLength(2);
    expect(g.linhas[0]).toMatchObject({ fonte: "arquivo", valorCentavos: -1980 });

    // A segunda foi categorizada por você: é ela que fica
    const lazer = (await admin`select id from categorias where nome = 'Lazer'`)[0].id as number;
    await trocarCategoria(g.linhas[1].id, { categoriaId: lazer });
    const r = await decidirDuplicado({ ids: g.linhas.map((l) => l.id), decisao: "apagar_copias" });
    expect(r).toEqual({ apagadas: 1, fica: g.linhas[1].id });
    expect(await contarDuplicados()).toBe(0);
    const [{ n }] = await admin`select count(*)::int as n from transacoes`;
    expect(n).toBe(2);

    // Reimportar a mesma fatura não traz a cópia de volta
    expect(await importar(e)).toMatchObject({ inseridas: 0, duplicados: 0 });
  });

  it("'são gastos diferentes' guarda a decisão (só o HMAC) e o caso não volta", async () => {
    await importar(fatura([["2026-10-30", "Uber *Trip", -1980], ["2026-10-30", "Uber *Trip", -1980]]));
    const [g] = await listarDuplicados();
    await decidirDuplicado({ ids: g.linhas.map((l) => l.id), decisao: "diferentes" });
    expect(await listarDuplicados()).toEqual([]);
    const [{ chave_hash }] = await admin`select chave_hash from duplicados_ignorados`;
    expect(chave_hash).toMatch(/^[0-9a-f]{64}$/);
    const [{ n }] = await admin`select count(*)::int as n from transacoes`;
    expect(n).toBe(2);
  });

  it("o servidor confere o grupo: ids que não são iguais são recusados", async () => {
    await importar(fatura([["2026-10-30", "Uber *Trip", -1980], ["2026-10-29", "Padaria Exemplo", -800]]));
    const ids = (await admin`select id from transacoes order by id`).map((x) => x.id as number);
    await expect(decidirDuplicado({ ids, decisao: "apagar_copias" })).rejects.toBeInstanceOf(GrupoInvalido);
  });

  it("arquivo × banco com valor diferente: aparece para conferir, fica o escolhido com a sua categoria e a cópia não volta", async () => {
    await importar(fatura([["2026-10-05", "Curso Exemplo - Parcela 2/10", -45000]]));
    const educacao = (await admin`select id from categorias where nome = 'Educação'`)[0].id as number;
    const [{ id: doArquivo }] = await admin`select id from transacoes`;
    await trocarCategoria(doArquivo as number, { categoriaId: educacao });

    // O banco traz a mesma compra com outro valor: o casamento automático (mesmo valor) não pega
    const doSync = {
      arquivo: "Nubank (sincronizado)",
      tipo: "cartao" as const,
      formato: "pluggy" as const,
      faturaAberta: false,
      transacoes: [{ data: "2026-10-05", descricaoOriginal: "CURSO EXEMPLO", valorCentavos: -46200, idExterno: "tx-curso", ignorarNoTotal: false, mesReferencia: "2026-11" }],
    };
    expect((await importar(doSync)).duplicados).toBe(1);
    const [g] = await listarDuplicados();
    expect(g.tipo).toBe("entre_fontes");
    expect(g.linhas.map((l) => [l.fonte, l.valorCentavos])).toEqual([["arquivo", -45000], ["banco", -46200]]);

    // Fica o do banco; a categoria que você escolheu no do arquivo vai junto
    const banco = g.linhas[1].id;
    expect(await decidirDuplicado({ ids: g.linhas.map((l) => l.id), decisao: "apagar_copias", fica: banco })).toEqual({ apagadas: 1, fica: banco });
    const linhas = await admin`select id, categoria_id, origem_categoria from transacoes`;
    expect(linhas).toEqual([{ id: banco, categoria_id: educacao, origem_categoria: "manual" }]);

    // Nem a fatura nem o sync trazem a cópia de volta
    expect(await importar(fatura([["2026-10-05", "Curso Exemplo - Parcela 2/10", -45000]]))).toMatchObject({ inseridas: 0, duplicados: 0 });
    expect(await importar(doSync)).toMatchObject({ inseridas: 0, duplicados: 0 });
  });

  it("'fica' precisa ser do grupo", async () => {
    await importar(fatura([["2026-10-30", "Uber *Trip", -1980], ["2026-10-30", "Uber *Trip", -1980]]));
    const [g] = await listarDuplicados();
    await expect(decidirDuplicado({ ids: g.linhas.map((l) => l.id), decisao: "apagar_copias", fica: 999 })).rejects.toBeInstanceOf(GrupoInvalido);
  });
});
