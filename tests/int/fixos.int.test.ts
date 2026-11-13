import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { desmarcarFixo, excluirFixo, listarFixos, marcarFixo } from "@/lib/fixos";
import { criarTransacao, listarTransacoes } from "@/lib/transacoes";
import { resumoParaTela } from "@/lib/resumo";
import { db } from "@/lib/db";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

function entrada(fixture: string): EntradaImportacao {
  const r = lerExtrato(fixture, readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), "utf8"));
  return { arquivo: fixture, tipo: r.tipo, formato: r.formato, faturaAberta: false, transacoes: r.transacoes };
}
const drogasil = async (mes = "2026-10") => (await listarTransacoes({ mes })).find((t) => t.descricaoOriginal === "Drogasil")!;

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  delete process.env.CLOUDFLARE_AI_TOKEN;
});

beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin`update categorias set tipo = 'variavel' where nome = 'Saúde'`;
  await importar(entrada("nubank-exemplo.csv"));
});

afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
});

describe("gasto fixo", () => {
  it("marcar: vira fixo (categoria continua variável), soma no custo fixo e fica cifrado no banco", async () => {
    const antes = await resumoParaTela("2026-10");
    const d = await drogasil();
    expect(d).toMatchObject({ categoriaNome: "Saúde", categoriaTipo: "variavel", marcadoFixo: false });

    expect(await marcarFixo(d.id)).toBe("DROGASIL");
    expect(await drogasil()).toMatchObject({ marcadoFixo: true, categoriaNome: "Saúde" });
    const depois = await resumoParaTela("2026-10");
    expect(depois.fixoVsVariavel.fixoCentavos - antes.fixoVsVariavel.fixoCentavos).toBe(5732);
    expect(antes.fixoVsVariavel.variavelCentavos - depois.fixoVsVariavel.variavelCentavos).toBe(5732);

    const linhas = await admin`select padrao_cifrado, padrao_hash from fixos`;
    expect(linhas).toHaveLength(1);
    expect(JSON.stringify(linhas)).not.toMatch(/DROGASIL/i);
    expect(linhas[0].padrao_cifrado).toMatch(/^v1\./);

    // Marcar de novo não duplica
    await marcarFixo(d.id);
    expect(await listarFixos()).toHaveLength(1);
  });

  it("vale para os iguais que chegam depois (outro mês)", async () => {
    await marcarFixo((await drogasil()).id);
    const conta = (await admin<{ id: number }[]>`select id from contas order by id limit 1`)[0].id;
    await criarTransacao({ data: "2026-11-15", descricao: "Drogasil", valorCentavos: -6000, categoriaId: null, contaId: conta });
    expect(await drogasil("2026-11")).toMatchObject({ marcadoFixo: true });
    expect((await listarTransacoes({ mes: "2026-10" })).filter((t) => t.marcadoFixo)).toHaveLength(1);
  });

  it("desmarcar (pelo gasto ou em Ajustes) tira a marca de todos os iguais", async () => {
    const d = await drogasil();
    await marcarFixo(d.id);
    expect(await desmarcarFixo(d.id)).toBe(true);
    expect(await drogasil()).toMatchObject({ marcadoFixo: false });
    expect(await listarFixos()).toHaveLength(0);

    await marcarFixo(d.id);
    const [f] = await listarFixos();
    expect(await excluirFixo(f.id)).toBe(true);
    expect(await drogasil()).toMatchObject({ marcadoFixo: false });
    expect(await marcarFixo(999999)).toBeNull();
  });
});
