import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { urlAdminTeste, urlAppTeste } from "../helpers/supabase-local";
import { lerExtrato } from "@/lib/parse";
import { importar, type EntradaImportacao } from "@/lib/importar";
import { acertoDaIA, categorizarComIA } from "@/lib/categorize";
import { dicaDoMes } from "@/lib/analise";
import { listarTransacoes, trocarCategoria } from "@/lib/transacoes";
import { db } from "@/lib/db";
import { avisoDaLeticia, conversarComLeticia } from "@/lib/leticia-db";
import { alterarConfiguracoes } from "@/lib/configuracoes";

const admin = postgres(urlAdminTeste(), { max: 1, onnotice: () => {} });

function entrada(fixture: string): EntradaImportacao {
  const r = lerExtrato(fixture, readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), "utf8"));
  return { arquivo: fixture, tipo: r.tipo, formato: r.formato, faturaAberta: false, transacoes: r.transacoes };
}

/** IA simulada: devolve `resposta(usuario)` no formato do Workers AI e guarda o que recebeu. */
function iaSimulada(resposta: (usuario: string, sistema: string) => unknown, status = 200) {
  const recebidos: string[] = [];
  const f = vi.fn(async (_url: string, init?: RequestInit) => {
    const corpo = JSON.parse(String(init?.body));
    const usuario = corpo.messages.find((m: { role: string }) => m.role === "user").content;
    const sistema = corpo.messages.find((m: { role: string }) => m.role === "system").content;
    recebidos.push(usuario);
    return new Response(JSON.stringify({ success: status === 200, result: { response: resposta(usuario, sistema) }, errors: [] }), { status });
  });
  vi.stubGlobal("fetch", f);
  return { f, recebidos };
}

beforeAll(() => {
  process.env.DATABASE_URL = urlAppTeste();
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

beforeEach(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  process.env.CLOUDFLARE_ACCOUNT_ID = "conta";
  process.env.CLOUDFLARE_AI_TOKEN = "token";
});

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await admin`truncate transacoes, importacoes, regras, fixos, analises restart identity cascade`;
  await admin.end();
  await db().end();
  globalThis.__sobraDb = undefined;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_AI_TOKEN;
});

describe("categorização pela IA", () => {
  it("confiança ≥ 0,7 categoriza; abaixo vira palpite para revisar, com alternativas", async () => {
    const { recebidos } = iaSimulada((u) => {
      const itens = [];
      for (const linha of u.split("Classifique:")[1].split("\n")) {
        const m = linha.match(/^(\d+)\. (.+)$/);
        if (m && /LOJA DO ZE/.test(m[2])) itens.push({ i: +m[1], categoria: "Lazer", confianca: 0.55, alternativas: ["Compras", "Outros"] });
        if (m && /PASSAGENS EXEMPLO/.test(m[2])) itens.push({ i: +m[1], categoria: "Lazer", confianca: 0.92 });
      }
      return { itens };
    });
    const r = await importar(entrada("nubank-exemplo.csv"));
    expect(r.ia).toMatchObject({ categorizadas: 1, paraRevisar: 1 });
    // estorno (positivo) e pagamento não vão; colchões vai mas a IA não respondeu → continua sem categoria
    expect(recebidos.join()).toContain("LOJA DO ZE");
    expect(recebidos.join()).not.toContain("ESTORNO");

    const lista = await listarTransacoes({ mes: "2026-10" });
    const ze = lista.find((t) => t.descricaoOriginal === "Pag*Loja do Ze")!;
    expect(ze).toMatchObject({ categoriaNome: "Lazer", origem: "ia", precisaRevisao: true });
    expect(ze.confiancaIA).toBeCloseTo(0.55);
    expect(ze.alternativasIA).toHaveLength(2);
    expect(lista.find((t) => t.descricaoOriginal.startsWith("Passagens"))).toMatchObject({ categoriaNome: "Lazer", origem: "ia", precisaRevisao: false });
    expect(lista.find((t) => t.descricaoOriginal.startsWith("Colchoes"))?.categoriaId).toBeNull();
  });

  it("Pix para pessoas nunca vai para a IA", async () => {
    const { recebidos } = iaSimulada(() => ({ itens: [] }));
    const r = await importar(entrada("nubank-conta-longo.csv"));
    expect(r.ia?.naoEnviadas).toBeGreaterThan(0);
    const tudo = recebidos.join("\n");
    expect(tudo).not.toMatch(/Fulano|Ciclano|Beltran|EMPRESA EXEMPLO|\d{3}\.\d{3}|Agência|Conta:/i);
    expect(tudo).toContain("MERCEARIA EXEMPLO");
  });

  it("IA desligada ou com erro: a importação continua e nada é categorizado por ela", async () => {
    delete process.env.CLOUDFLARE_AI_TOKEN;
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const r1 = await importar(entrada("nubank-exemplo.csv"));
    expect(r1.inseridas).toBe(15);
    expect(r1.ia).toMatchObject({ erro: "IA não configurada" });
    expect(f).not.toHaveBeenCalled();

    process.env.CLOUDFLARE_AI_TOKEN = "token";
    iaSimulada(() => null, 500);
    const r2 = await categorizarComIA({ mes: "2026-10" });
    expect(r2.erro).toMatch(/IA respondeu 500/);
    expect((await listarTransacoes({ mes: "2026-10" })).some((t) => t.origem === "ia")).toBe(false);
  });
});

describe("dica do mês", () => {
  it("IA desligada: dica do app, sem chamar a rede", async () => {
    await importar(entrada("nubank-exemplo.csv"));
    delete process.env.CLOUDFLARE_AI_TOKEN;
    const d = await dicaDoMes("2026-10");
    expect(d.origem).toBe("app");
    expect(d.dicas.length).toBeGreaterThan(0);
  });

  it("número inventado pela IA: descarta e usa a dica do app", async () => {
    iaSimulada(() => ({ itens: [] }));
    await importar(entrada("nubank-exemplo.csv"));
    iaSimulada(() => ({ dicas: ["Você gastou R$ 9.876,54 com coisas aleatórias."] }));
    const d = await dicaDoMes("2026-10");
    expect(d).toMatchObject({ origem: "app", aviso: expect.stringMatching(/números que não estão no resumo/) });
  });

  it("dica válida é guardada cifrada e reaproveitada até os dados mudarem", async () => {
    iaSimulada(() => ({ itens: [] }));
    await importar(entrada("nubank-exemplo.csv"));
    const { f } = iaSimulada(() => ({ dicas: ["Educação foi o maior bloco do mês. Vale planejar."] }));
    const d1 = await dicaDoMes("2026-10");
    expect(d1).toMatchObject({ origem: "ia", dicas: ["Educação foi o maior bloco do mês. Vale planejar."] });
    const [salva] = await admin`select texto_ia_cifrado, resumo_cifrado from analises where mes = '2026-10'`;
    expect(salva.texto_ia_cifrado).toMatch(/^v1\./);
    expect(JSON.stringify(salva)).not.toContain("Educação");

    await dicaDoMes("2026-10"); // nada mudou: não chama a IA de novo
    expect(f).toHaveBeenCalledTimes(1);
    await dicaDoMes("2026-10", true); // pediu para refazer
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("LeticiaIA", () => {
  beforeEach(async () => {
    // A LeticiaIA lê reserva, configurações, saldos e parcelas: nada cifrado com a chave de outro arquivo de teste
    await admin`update configuracoes set valor_cifrado = null`;
    await admin`truncate reserva_movimentos, reserva_posicoes, compromissos, duplicados_ignorados, transacoes_apagadas restart identity cascade`;
    await admin`update contas set saldo_cifrado = null, saldo_em = null`;
  });
  afterAll(async () => {
    await admin`delete from configuracoes where chave = 'meta_reserva_centavos'`;
  });

  it("guardar mais sem meta: o app responde sozinho (nem chama a IA) e aponta a Reserva", async () => {
    const { f } = iaSimulada(() => ({ resposta: "não deveria ser chamada" }));
    expect(await conversarComLeticia({ assunto: "guardar", historico: [] })).toEqual({
      fonte: "app",
      texto: expect.stringMatching(/Defina a meta/),
      tela: "/reserva",
      iaLigada: true,
    });
    expect(f).not.toHaveBeenCalled();
  });

  it("a IA recebe o guia do app e só números do app (nunca o nome de quem recebe Pix); a tela sugerida vale se for do app", async () => {
    await importar(entrada("nubank-conta-exemplo.csv"));
    await alterarConfiguracoes({ metaReservaCentavos: 1500000 });
    const { recebidos } = iaSimulada(() => ({ resposta: "Comece pelos gastos variáveis que mais pesam e guarde a diferença.", tela: "/reserva" }));
    const r = await conversarComLeticia({ pergunta: "onde corto?", historico: [{ papel: "voce", texto: "oi" }] });
    expect(r).toEqual({ fonte: "ia", texto: "Comece pelos gastos variáveis que mais pesam e guarde a diferença.", tela: "/reserva", iaLigada: true });
    const tudo = recebidos.join(" ");
    expect(tudo).toContain('"meta":15000');
    expect(tudo).toContain("Categorizar em lote"); // o guia vai junto
    // Pix para pessoas nunca vai com nome (M SILVA, IMOBILIARIA EXEMPLO são Pix na fixture)
    expect(tudo).not.toMatch(/M SILVA|IMOBILIARIA/);

    // Tela que não é do app é descartada
    iaSimulada(() => ({ resposta: "Abra a tela de administração para resolver.", tela: "https://exemplo.invalido" }));
    expect(await conversarComLeticia({ pergunta: "como importo?", historico: [] })).toMatchObject({ fonte: "ia", tela: null });
  });

  it("número inventado pela IA: o app responde no lugar, pelo assunto da pergunta", async () => {
    await alterarConfiguracoes({ metaReservaCentavos: 1500000 });
    iaSimulada(() => ({ resposta: "Corte R$ 987.654,32 por mês e a meta chega amanhã." }));
    const r = await conversarComLeticia({ assunto: "guardar", historico: [] });
    expect(r.fonte).toBe("app");
    expect(r.texto).not.toContain("987");
    iaSimulada(() => ({ resposta: "Você ainda pode gastar R$ 987,00 por dia." }));
    expect(await conversarComLeticia({ pergunta: "como importo a fatura?", historico: [] })).toMatchObject({ fonte: "app", tela: "/importar" });
  });

  it("IA fora do ar: o app responde no lugar", async () => {
    await alterarConfiguracoes({ metaReservaCentavos: 1500000 });
    iaSimulada(() => ({}), 500);
    expect((await conversarComLeticia({ assunto: "cobrancas", historico: [] })).fonte).toBe("app");
  });

  it("aviso do canto: nada com o mês tranquilo; duplicados para conferir viram aviso", async () => {
    await importar(entrada("nubank-conta-exemplo.csv"));
    expect(await avisoDaLeticia()).toBeNull();
    const e = entrada("nubank-conta-exemplo.csv");
    await importar({ ...e, arquivo: "copia.csv", transacoes: [{ ...e.transacoes[0], idExterno: "copia-1" }] });
    expect(await avisoDaLeticia()).toMatchObject({ tela: "/gastos/duplicados", texto: expect.stringMatching(/duplicado/) });
  });
});

describe("medir a IA de categorização", () => {
  it("guarda o palpite original e a versão; aceito = você não trocou; os exemplos parecidos vão no pedido", async () => {
    const { recebidos } = iaSimulada((usuario) => {
      const itens = [];
      for (const linha of usuario.split("Classifique:")[1].split("\n")) {
        const m = linha.match(/^(\d+)\. (.+)$/);
        if (m) itens.push({ i: Number(m[1]), categoria: "Lazer", confianca: 0.9 });
      }
      return { itens };
    });
    await importar(entrada("nubank-exemplo.csv"));
    // O pedido leva a descrição das categorias
    expect(recebidos[0]).toContain("- Mercado: supermercado");
    const ia = await admin<{ id: number; categoria_ia: number; ia_versao: number }[]>`select id, categoria_ia, ia_versao from transacoes where origem_categoria = 'ia' order by id`;
    expect(ia.length).toBeGreaterThan(1);
    expect(ia.every((x) => x.ia_versao === 2 && x.categoria_ia !== null)).toBe(true);
    const total = ia.length;
    expect(await acertoDaIA()).toEqual([{ versao: 2, palpites: total, aceitos: total }]);

    // Você troca um: vira palpite não aceito
    const compras = (await admin`select id from categorias where nome = 'Compras'`)[0].id as number;
    await trocarCategoria(ia[0].id, { categoriaId: compras });
    expect(await acertoDaIA()).toEqual([{ versao: 2, palpites: total, aceitos: total - 1 }]);
  });
});
