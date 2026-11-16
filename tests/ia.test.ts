import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { descricaoParaIA, ehTransferencia, rotuloParaIA } from "@/lib/privacidade";
import { CONFIANCA_MINIMA, interpretarCategorizacao, montarPedidoCategorizacao, type CategoriaIA } from "@/lib/ia-categorizacao";
import { ErroIA, gerarJson } from "@/lib/ai";

const CATS: CategoriaIA[] = [
  { id: 1, nome: "Moradia", tipo: "fixo" },
  { id: 2, nome: "Mercado", tipo: "variavel" },
  { id: 4, nome: "Delivery", tipo: "variavel" },
  { id: 5, nome: "Transporte", tipo: "variavel" },
  { id: 8, nome: "Saúde", tipo: "variavel" },
  { id: 14, nome: "Receita PJ", tipo: "receita" },
  { id: 99, nome: "Outros", tipo: "variavel" },
];

describe("privacidade: o que pode ir para a IA", () => {
  it.each([
    ["Transferência enviada pelo Pix - Fulano Exemplo - •••.000.000-•• - BANCO EXEMPLO", null],
    ["Transferência Recebida - Beltrano Exemplo - •••.000.111-••", null],
    ["Pix enviado - Ciclano", null],
    ["Compra no débito - MERCEARIA EXEMPLO", "MERCEARIA EXEMPLO"],
    ["iFood - NuPay", "IFOOD - NUPAY"],
    ["Posto Shell", "POSTO SHELL"],
    ["Colchoes Exemplo - Parcela 4/10", "COLCHOES EXEMPLO"],
  ])("%s → %s", (original, esperado) => {
    expect(descricaoParaIA(original)).toBe(esperado);
  });

  it("transferência nunca sai; em resumos vira rótulo genérico", () => {
    expect(ehTransferencia("Transferência enviada pelo Pix - Fulano")).toBe(true);
    expect(rotuloParaIA("Transferência enviada pelo Pix - Fulano Exemplo")).toBe("Pix/transferência para pessoa");
    expect(rotuloParaIA("Posto Shell")).toBe("POSTO SHELL");
  });
});

describe("pedido de categorização", () => {
  it("lista as categorias (sem receita), os exemplos e os itens numerados", () => {
    const [sistema, usuario] = montarPedidoCategorizacao(["POSTO SHELL", "DROGASIL"], CATS, [{ descricao: "IFOOD - NUPAY", categoria: "Delivery" }]);
    expect(sistema.role).toBe("system");
    expect(usuario.content).toContain("- Mercado");
    expect(usuario.content).not.toContain("Receita PJ");
    expect(usuario.content).toContain("IFOOD - NUPAY → Delivery");
    expect(usuario.content).toContain("1. POSTO SHELL\n2. DROGASIL");
  });
});

describe("interpretar a resposta da IA", () => {
  it("mapeia nomes (sem diferenciar acento/maiúscula), limita confiança e alternativas", () => {
    const p = interpretarCategorizacao(
      {
        itens: [
          { i: 1, categoria: "transporte", confianca: 0.95, alternativas: ["Outros", "Transporte", "Mercado", "Delivery"] },
          { i: 2, categoria: "SAUDE", confianca: 1.7 },
        ],
      },
      2,
      CATS,
    );
    expect(p).toEqual([
      { indice: 0, categoriaId: 5, confianca: 0.95, alternativas: [99, 2] },
      { indice: 1, categoriaId: 8, confianca: 1, alternativas: [] },
    ]);
  });

  it("ignora o que não serve: índice fora, repetido, categoria inexistente ou receita", () => {
    const p = interpretarCategorizacao(
      {
        itens: [
          { i: 0, categoria: "Mercado", confianca: 0.9 },
          { i: 3, categoria: "Mercado", confianca: 0.9 },
          { i: 1, categoria: "Viagem espacial", confianca: 0.9 },
          { i: 1, categoria: "Receita PJ", confianca: 0.9 },
          { i: 2, categoria: "Mercado", confianca: 0.4 },
          { i: 2, categoria: "Delivery", confianca: 0.9 },
        ],
      },
      2,
      CATS,
    );
    expect(p).toEqual([{ indice: 1, categoriaId: 2, confianca: 0.4, alternativas: [] }]);
    expect(p[0].confianca < CONFIANCA_MINIMA).toBe(true);
  });

  it("formato errado vira lista vazia (nunca quebra)", () => {
    expect(interpretarCategorizacao("texto solto", 2, CATS)).toEqual([]);
    expect(interpretarCategorizacao({ itens: "x" }, 2, CATS)).toEqual([]);
    expect(interpretarCategorizacao(null, 2, CATS)).toEqual([]);
  });
});

describe("cliente Workers AI (fetch simulado)", () => {
  const msgs = [{ role: "user" as const, content: "oi" }];
  beforeEach(() => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "conta-teste";
    process.env.CLOUDFLARE_AI_TOKEN = "token-teste";
    delete process.env.AI_MODEL;
    delete process.env.CLOUDFLARE_AI_BASE_URL;
  });
  afterEach(() => vi.unstubAllGlobals());

  const responder = (status: number, corpo: unknown) =>
    vi.fn(async () => new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status }));

  it("chama o endpoint certo, com token e JSON mode; aceita resposta já em objeto", async () => {
    const f = responder(200, { success: true, result: { response: { itens: [] } } });
    vi.stubGlobal("fetch", f);
    expect(await gerarJson(msgs, { type: "object" })).toEqual({ itens: [] });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/conta-teste/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-teste");
    expect(JSON.parse(init.body as string)).toMatchObject({ messages: msgs, response_format: { type: "json_schema", json_schema: { type: "object" } } });
  });

  it("aceita resposta em texto JSON", async () => {
    vi.stubGlobal("fetch", responder(200, { success: true, result: { response: '{"ok":1}' } }));
    expect(await gerarJson(msgs, {})).toEqual({ ok: 1 });
  });

  it("sem configuração: desligada, sem chamar a rede", async () => {
    delete process.env.CLOUDFLARE_AI_TOKEN;
    const f = responder(200, {});
    vi.stubGlobal("fetch", f);
    await expect(gerarJson(msgs, {})).rejects.toMatchObject({ motivo: "desligada" });
    expect(f).not.toHaveBeenCalled();
  });

  it("cota esgotada (429): não tenta de novo", async () => {
    const f = responder(429, { success: false, errors: [{ message: "daily neurons limit" }] });
    vi.stubGlobal("fetch", f);
    await expect(gerarJson(msgs, {})).rejects.toMatchObject({ motivo: "cota" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("JSON Mode couldn't be met / texto inválido: tenta 2x e falha com motivo json", async () => {
    const f = responder(200, { success: false, errors: [{ message: "JSON Mode couldn't be met" }] });
    vi.stubGlobal("fetch", f);
    await expect(gerarJson(msgs, {})).rejects.toBeInstanceOf(ErroIA);
    expect(f).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", responder(200, { success: true, result: { response: "isso não é json" } }));
    await expect(gerarJson(msgs, {})).rejects.toMatchObject({ motivo: "json" });
  });

  it("erro de rede vira ErroIA", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(gerarJson(msgs, {})).rejects.toMatchObject({ motivo: "rede" });
  });
});

import { dicaDoApp, filtrarDicas, montarPedidoDica, montarResumoParaIA, numerosConferem, numerosNoTexto } from "@/lib/dica";
import { resumoDoMes, type TransacaoMetrica } from "@/lib/metrics";

describe("dica do mês", () => {
  const t = (data: string, desc: string, reais: number, conta: "cartao" | "conta", cat: [number, string, "fixo" | "variavel" | "receita"] | null, ignorar = false): TransacaoMetrica => ({
    data, mes: data.slice(0, 7), descricao: desc.toUpperCase(), descricaoOriginal: desc, valorCentavos: Math.round(reais * 100), contaTipo: conta,
    categoriaId: cat?.[0] ?? null, categoriaNome: cat?.[1] ?? null, categoriaCor: "#000000", categoriaTipo: cat?.[2] ?? null, ignorarNoTotal: ignorar,
  });
  const ts = [
    t("2026-09-01", "Salário", 5000, "conta", [14, "Receita PJ", "receita"]),
    t("2026-09-05", "Aluguel", -1500, "conta", [1, "Moradia", "fixo"]),
    t("2026-09-10", "iFood", -200, "cartao", [4, "Delivery", "variavel"]),
    t("2026-10-01", "Salário", 5000, "conta", [14, "Receita PJ", "receita"]),
    t("2026-10-05", "Aluguel", -1500, "conta", [1, "Moradia", "fixo"]),
    t("2026-10-10", "iFood", -640, "cartao", [4, "Delivery", "variavel"]),
    t("2026-10-12", "Transferência enviada pelo Pix - Fulano Exemplo da Silva", -300, "conta", [2, "Mercado", "variavel"]),
  ];
  const r = resumoDoMes(ts, "2026-10", { mesesReserva: 6, reservaAtualCentavos: 300000 });
  const resumo = montarResumoParaIA(r);

  it("o resumo para a IA tem só números calculados e nenhum nome de pessoa", () => {
    expect(resumo).toMatchObject({ entrou: 5000, saiu: 2440, sobrou: 2560, economias_possiveis: [{ categoria: "Delivery", cortando_20pct_por_mes: 128 }, { categoria: "Mercado", cortando_20pct_por_mes: 60 }] });
    expect(JSON.stringify(montarPedidoDica(resumo))).not.toMatch(/Fulano|Silva/);
  });

  it("extrai números no formato brasileiro", () => {
    expect(numerosNoTexto("Sobrou R$ 2.560,00 (12%) e R$ 128 em 2 pedidos")).toEqual([2560, 12, 128, 2]);
  });

  it("aceita números do resumo (com arredondamento) e contagens pequenas; recusa inventados", () => {
    expect(numerosConferem("Sobraram R$ 2.560. Cortando 20% do Delivery dá R$ 128 por mês.", resumo)).toBe(true);
    expect(numerosConferem("Delivery subiu 220% e foi a R$ 640,00.", resumo)).toBe(true);
    expect(numerosConferem("Dois pedidos a menos por semana deixam uns R$ 350 a mais.", resumo)).toBe(false); // 350 não está no resumo
    expect(numerosConferem("Você gastou R$ 9.999 com lazer.", resumo)).toBe(false);
  });

  it("filtra dicas: descarta a que inventou número e mantém as outras", () => {
    const d = filtrarDicas({ dicas: ["Sobraram R$ 2.560 este mês.", "Corte e economize R$ 777 por mês.", "  ", 42] }, resumo);
    expect(d).toEqual(["Sobraram R$ 2.560 este mês."]);
    expect(filtrarDicas("não é objeto", resumo)).toEqual([]);
  });

  it("dica do app (sem IA) usa só números do cálculo", () => {
    const d = dicaDoApp(r);
    expect(d[0]).toMatch(/^Delivery subiu 220% e chegou a R\$ 640,00/);
    for (const texto of d) expect(numerosConferem(texto.replace(/R\$ ([\d.]+),00/g, "R$ $1"), resumo)).toBe(true);
  });
});

describe("IA mais esperta (passo 1)", () => {
  it("escolherExemplos: os seus parecidos com o lote vêm antes dos recentes", async () => {
    const { escolherExemplos } = await import("@/lib/ia-categorizacao");
    const candidatos = [
      { descricao: "POSTO SHELL", categoria: "Carro" },
      { descricao: "DROGASIL", categoria: "Saúde" },
      { descricao: "UBER EATS", categoria: "Delivery" },
      { descricao: "PADARIA EXEMPLO", categoria: "Mercado" },
    ];
    expect(escolherExemplos(["UBER EATS PEDIDO", "PADARIA EXEMPLO CENTRO"], candidatos, 3).map((e) => e.descricao)).toEqual(["UBER EATS", "PADARIA EXEMPLO", "POSTO SHELL"]); // empate: ordem de prioridade
    expect(escolherExemplos(["NADA PARECIDO"], candidatos, 2).map((e) => e.descricao)).toEqual(["POSTO SHELL", "DROGASIL"]);
  });
  it("descreverCategorias: o que entra em cada uma e lojas suas; receita fica de fora", async () => {
    const { descreverCategorias } = await import("@/lib/ia-categorizacao");
    const t = descreverCategorias(
      [
        { id: 1, nome: "Delivery", tipo: "variavel" },
        { id: 2, nome: "Pets", tipo: "variavel" },
        { id: 3, nome: "Receita PJ", tipo: "receita" },
      ],
      [
        { descricao: "IFOOD", categoria: "Delivery" },
        { descricao: "RAPPI", categoria: "Delivery" },
      ],
    );
    expect(t).toBe("- Delivery: apps e restaurantes por entrega (iFood, Rappi, Zé Delivery) — suas: IFOOD, RAPPI\n- Pets");
  });
  it("o pedido leva a descrição das categorias e manda priorizar os exemplos", async () => {
    const { montarPedidoCategorizacao } = await import("@/lib/ia-categorizacao");
    const [sistema, usuario] = montarPedidoCategorizacao(["X"], [{ id: 1, nome: "Mercado", tipo: "variavel" }], [{ descricao: "PADARIA", categoria: "Mercado" }]);
    expect(sistema.content).toMatch(/valem mais que o seu palpite/);
    expect(usuario.content).toContain("- Mercado: supermercado, padaria");
    expect(usuario.content).toContain("suas: PADARIA");
  });
  it("textoAcerto: total e a comparação antes × depois", async () => {
    const { textoAcerto } = await import("@/lib/ia-categorizacao");
    expect(textoAcerto([])).toBeNull();
    expect(textoAcerto([{ versao: 2, palpites: 4, aceitos: 3 }])).toEqual({ principal: "Palpites da IA que você manteve: 75% (3 de 4).", comparacao: null });
    expect(textoAcerto([{ versao: 1, palpites: 10, aceitos: 6 }, { versao: 2, palpites: 10, aceitos: 9 }])?.comparacao).toBe("Antes da melhoria: 60% de 10 · depois: 90% de 10.");
  });
});
