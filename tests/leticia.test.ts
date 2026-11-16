import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  assuntoDaPergunta,
  avisoDoDia,
  conferirResposta,
  diasAteOFimDoMes,
  montarContexto,
  montarPedido,
  quantoPorDia,
  respostaDoApp,
  type DadosLeticia,
} from "@/lib/leticia";
import { GUIA, secaoDoGuia, TELAS } from "@/lib/leticia-guia";
import type { ResumoMes } from "@/lib/metrics";
import type { SaldoProjetado } from "@/lib/planejamento";

const resumo = {
  porCategoria: [
    { categoriaId: 4, nome: "Delivery", centavos: 60000, tipo: "variavel" },
    { categoriaId: 2, nome: "Mercado", centavos: 45000, tipo: "variavel" },
    { categoriaId: null, nome: "Sem categoria", centavos: 99999, tipo: null },
  ],
  anomalias: [
    { tipo: "categoria", categoria: "Delivery", centavos: 60000, mediaCentavos: 40000, variacaoPct: 50 },
    { tipo: "gasto", descricao: "Transferência enviada pelo Pix - Fulana de Tal", data: "2026-11-03", categoria: "Família", centavos: 90000, mediaCentavos: 20000 },
  ],
} as unknown as ResumoMes;

const saldo: SaldoProjetado = {
  saldoHojeCentavos: 300000,
  faturaCentavos: 120000,
  faturaVencimento: "2026-11-20",
  aindaVaoCair: [{ exemplo: "Pagamento de boleto - ACADEMIA EXEMPLO", centavos: 9990, dia: 25 }],
  projetadoCentavos: 170010,
};

const dados = (p: Partial<DadosLeticia> = {}): DadosLeticia => ({
  hoje: "2026-11-16",
  mesHoje: "2026-11",
  reserva: null,
  mes: { paraIA: { mes: "Novembro 2026" } as never, resumo },
  saldo,
  comprometido: [{ mes: "2026-12", centavos: 25000, parcelas: 2 }],
  recorrentes: [
    { padrao: "NETFLIX", exemplo: "Netflix.com", centavos: 4490, dia: 10, contaTipo: "cartao", meses: 4, jaCaiu: true },
    { padrao: "FULANA", exemplo: "Pix para Fulana de Tal", centavos: 80000, dia: 5, contaTipo: "conta", meses: 3, jaCaiu: false },
  ],
  ...p,
});

describe("guia do app", () => {
  it("toda tela da lista existe no app, e o guia só cita telas da lista", () => {
    for (const endereco of Object.keys(TELAS)) {
      const rota = endereco.split("?")[0];
      expect(existsSync(path.join("app/(app)", rota, "page.tsx")), endereco).toBe(true);
    }
    for (const s of GUIA) if (s.tela) expect(Object.keys(TELAS)).toContain(s.tela);
    expect(new Set(GUIA.map((s) => s.id)).size).toBe(GUIA.length);
  });

  it("todo nome de botão ou bloco citado entre aspas no guia existe nas telas", () => {
    const fontes: string[] = [];
    const ler = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) ler(p);
        else if (/\.tsx?$/.test(f)) fontes.push(readFileSync(p, "utf8"));
      }
    };
    ler("app");
    ler("components");
    const codigo = fontes.join("\n");
    const citados = GUIA.flatMap((s) => [...s.texto.matchAll(/"([^"]+)"/g)].map((m) => m[1])).filter((c) => !c.includes("…"));
    expect(citados.length).toBeGreaterThan(10);
    for (const c of citados) expect(codigo.includes(c), `"${c}" não aparece em app/ nem em components/`).toBe(true);
  });

  it("sem IA, a pergunta acha a seção certa do guia", () => {
    expect(secaoDoGuia("como importo a fatura do nubank?")?.id).toBe("importar");
    expect(secaoDoGuia("o que é gasto fixo")?.id).toBe("fixos");
    expect(secaoDoGuia("por que a compra de outubro está na fatura de novembro?")?.id).toBe("mes-do-cartao");
    expect(secaoDoGuia("tem coisa duplicada")?.id).toBe("duplicados");
    expect(secaoDoGuia("qual a capital da França")).toBeNull();
    expect(secaoDoGuia("bom dia, família")).toBeNull(); // "ia" é palavra inteira, não pedaço de "dia"
    expect(secaoDoGuia("a IA errou a categoria")?.id).toBe("ia-categorizacao");
  });
});

describe("assuntoDaPergunta", () => {
  it.each([
    ["Como guardar mais dinheiro?", "guardar"],
    ["onde posso economizar", "guardar"],
    ["Quanto ainda posso gastar até o fim do mês?", "quanto_posso_gastar"],
    ["Tem alguma cobrança estranha?", "cobrancas"],
    ["Onde gastei mais este mês?", "gastos_do_mes"],
    ["Como funciona o app?", "como_funciona"],
    ["como importo a fatura", "como_funciona"],
    ["oi", "livre"],
  ])("%s → %s", (p, a) => expect(assuntoDaPergunta(p)).toBe(a));
});

describe("contexto e conferência", () => {
  it("vai o guia, as telas e só números do app; nunca o nome de quem recebe Pix", () => {
    const ctx = montarContexto(dados());
    const json = JSON.stringify(ctx);
    expect(json).not.toContain("Fulana");
    expect(ctx.cobrancas_todo_mes.map((c) => c.descricao)).toEqual(["NETFLIX.COM", "Pix/transferência para pessoa"]);
    expect(ctx.quanto_ainda_posso_gastar).toMatchObject({ saldo_nas_contas_hoje: 3000, fatura_que_ainda_vence_este_mes: 1200, fatura_vence_dia: 20, sobra_ate_o_fim_do_mes: 1700.1, dias_ate_o_fim_do_mes: 15, por_dia: 113.34 });
    expect(ctx.parcelas_proximos_meses).toEqual([{ mes: "dez/2026", valor: 250, parcelas: 2 }]);
    expect(ctx.guia.length).toBe(GUIA.length);
    expect(ctx.numeros_do_guia).toEqual(expect.arrayContaining([7, 30]));
    expect(ctx.telas).toContainEqual({ endereco: "/gastos/categorizar", nome: "Categorizar em lote" });
  });

  it("conferirResposta: números do contexto e do guia passam; inventado não; tela só se for do app", () => {
    const ctx = montarContexto(dados());
    expect(conferirResposta({ resposta: "Sobram R$ 1.700,10 até o fim do mês, uns R$ 113,34 por dia.", tela: "/" }, ctx)).toEqual({
      texto: "Sobram R$ 1.700,10 até o fim do mês, uns R$ 113,34 por dia.",
      tela: "/",
    });
    expect(conferirResposta({ resposta: "A fatura do Nubank fecha 7 dias antes do vencimento.", tela: "/gastos" }, ctx)?.tela).toBe("/gastos");
    expect(conferirResposta({ resposta: "Você pode gastar R$ 987,00 por dia." }, ctx)).toBeNull();
    expect(conferirResposta({ resposta: "Abra o painel de administração agora.", tela: "/admin" }, ctx)).toEqual({ texto: "Abra o painel de administração agora.", tela: null });
    expect(conferirResposta({ resposta: "curto" }, ctx)).toBeNull();
    expect(conferirResposta(null, ctx)).toBeNull();
  });

  it("o pedido leva o contexto, até 6 mensagens anteriores e a pergunta por último", () => {
    const ctx = montarContexto(dados());
    const historico = Array.from({ length: 8 }, (_, i) => ({ papel: (i % 2 ? "ia" : "voce") as "ia" | "voce", texto: `m${i}` }));
    const msgs = montarPedido(ctx, historico, "quanto posso gastar?");
    expect(msgs[0].content).toContain("LeticiaIA");
    expect(msgs[1].content).toContain('"sobra_ate_o_fim_do_mes":1700.1');
    expect(msgs.slice(2, -1).map((m) => m.content)).toEqual(["m2", "m3", "m4", "m5", "m6", "m7"]);
    expect(msgs.at(-1)).toEqual({ role: "user", content: "quanto posso gastar?" });
  });
});

describe("resposta do app (sem IA)", () => {
  it("quanto ainda posso gastar: saldo − fatura − o que vai cair, por dia; sem saldo, pede a sincronização", () => {
    expect(diasAteOFimDoMes("2026-11-16")).toBe(15);
    expect(diasAteOFimDoMes("2026-02-28")).toBe(1);
    expect(quantoPorDia(saldo, "2026-11-16")).toBe(11334);
    expect(respostaDoApp("quanto_posso_gastar", "", dados())).toEqual({
      texto: "Hoje há R$ 3.000,00 nas contas. Tirando a fatura de R$ 1.200,00 que vence dia 20 e R$ 99,90 de cobranças que ainda vão cair, sobram R$ 1.700,10 até o fim do mês, uns R$ 113,34 por dia nos 15 dias que faltam. Não conto salário nem outras entradas.",
      tela: "/",
    });
    expect(respostaDoApp("quanto_posso_gastar", "", dados({ saldo: { ...saldo, projetadoCentavos: -5000 } })).texto).toContain("faltam R$ 50,00 para fechar o mês");
    expect(respostaDoApp("quanto_posso_gastar", "", dados({ saldo: null })).tela).toBe("/ajustes");
  });

  it("onde gastei mais: as maiores categorias (sem 'Sem categoria') e a que subiu", () => {
    expect(respostaDoApp("gastos_do_mes", "", dados()).texto).toBe(
      "Os maiores gastos do mês até agora: Delivery (R$ 600,00), Mercado (R$ 450,00). Delivery subiu 50% em relação à média dos meses anteriores (R$ 400,00).",
    );
    expect(respostaDoApp("gastos_do_mes", "", dados({ mes: null })).texto).toMatch(/Ainda não há gastos/);
  });

  it("cobrança estranha: o gasto fora do normal sem nome de pessoa, e as cobranças de todo mês", () => {
    const r = respostaDoApp("cobrancas", "", dados());
    expect(r.texto).not.toContain("Fulana");
    expect(r.texto).toContain("Pix/transferência para pessoa (R$ 900,00) está bem acima do normal em Família");
    expect(r.texto).toContain("Cobranças de todo mês: NETFLIX.COM (R$ 44,90)");
    expect(respostaDoApp("cobrancas", "", dados({ mes: null, recorrentes: [] })).texto).toBe("Nada fora do normal neste mês.");
  });

  it("guardar sem meta pede a meta; como funciona responde pelo guia; o que não sabe, diz que não sabe", () => {
    expect(respostaDoApp("guardar", "", dados())).toEqual({ texto: expect.stringMatching(/Editar meta/), tela: "/reserva" });
    expect(respostaDoApp("como_funciona", "como importo a fatura?", dados()).tela).toBe("/importar");
    expect(respostaDoApp("como_funciona", "Como funciona o app?", dados()).texto).toMatch(/^O Sobra mostra/);
    expect(respostaDoApp("livre", "qual a capital da França", dados()).texto).toMatch(/^Ainda não sei responder isso/);
  });
});

describe("aviso do canto", () => {
  it("só com algo relevante, nesta ordem: duplicados, mês no vermelho, categoria que subiu, gasto fora do normal", () => {
    expect(avisoDoDia({ duplicados: 2, saldo, resumo })).toEqual({ texto: "Tem 2 possíveis duplicados para conferir em Gastos.", assunto: null, tela: "/gastos/duplicados" });
    expect(avisoDoDia({ duplicados: 0, saldo: { ...saldo, projetadoCentavos: -5000 }, resumo })?.assunto).toBe("quanto_posso_gastar");
    expect(avisoDoDia({ duplicados: 0, saldo, resumo })).toEqual({ texto: "Delivery subiu 50% este mês. Quer ver onde dá para guardar mais?", assunto: "guardar", tela: null });
    expect(avisoDoDia({ duplicados: 0, saldo, resumo: { ...resumo, anomalias: [resumo.anomalias[1]] } })?.texto).toBe("Um gasto em Família saiu do normal este mês. Quer conferir?");
    expect(avisoDoDia({ duplicados: 0, saldo, resumo: { ...resumo, anomalias: [] } })).toBeNull();
    expect(avisoDoDia({ duplicados: 0, saldo: null, resumo: null })).toBeNull();
  });
});
