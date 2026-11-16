import { describe, expect, it } from "vitest";
import { gastosNovos, quando, textoSync } from "@/lib/sync-texto";
import type { EstadoSync } from "@/lib/sync";

const base: EstadoSync = { configurada: true, ultima: null, ultimaOk: null, consentimentoAte: null, atualizadoNoBancoEm: null, bancos: [] };
const agora = new Date("2026-11-15T12:00:00Z");

describe("textoSync", () => {
  it("desligada quando falta configurar", () => {
    expect(textoSync({ ...base, configurada: false }, "2026-11-15").linha).toMatch(/^Desligada/);
  });
  it("nunca rodou", () => {
    expect(textoSync(base, "2026-11-15", agora)).toEqual({ linha: "Ainda não sincronizou. Roda sozinha todo dia às 6h.", aviso: null });
  });
  it("última que deu certo, no horário de São Paulo", () => {
    const e = { ...base, ultimaOk: { em: "2026-11-15T09:02:00Z", inseridas: 3 }, ultima: { em: "2026-11-15T09:02:00Z", situacao: "ok" as const, inseridas: 3, erro: null } };
    expect(textoSync(e, "2026-11-15", agora)).toEqual({ linha: "Última: hoje às 06:02 · 3 lançamentos novos", aviso: null });
  });
  it("reconectar e erro viram aviso", () => {
    const r = textoSync({ ...base, ultima: { em: "2026-11-15T09:00:00Z", situacao: "reconectar", inseridas: 0, erro: "USER_AUTHORIZATION_EXPIRED" } }, "2026-11-15", agora);
    expect(r.aviso).toMatchObject({ tom: "erro", texto: expect.stringMatching(/Reconecte em meu\.pluggy\.ai/) });
    const e = textoSync({ ...base, ultima: { em: "2026-11-14T09:00:00Z", situacao: "erro", inseridas: 0, erro: "rede" } }, "2026-11-15", agora);
    expect(e.aviso?.texto).toBe("A última tentativa (ontem às 06:00) falhou. Não deu para falar com o Pluggy. O import de arquivo continua funcionando.");
    const x = textoSync({ ...base, ultima: { em: "2026-11-14T09:00:00Z", situacao: "erro", inseridas: 0, erro: "http_500" } }, "2026-11-15", agora);
    expect(x.aviso?.texto).toMatch(/Código: http_500\./);
  });
  it("consentimento perto de vencer avisa; longe, não", () => {
    expect(textoSync({ ...base, consentimentoAte: "2026-11-25T12:00:00Z" }, "2026-11-15", agora).aviso).toEqual({
      tom: "atencao",
      texto: "A autorização de um dos bancos vence em 25/11. Renove em meu.pluggy.ai para não parar.",
    });
    expect(textoSync({ ...base, consentimentoAte: "2026-11-15T13:00:00Z" }, "2026-11-15", agora).aviso?.texto).toMatch(/vence hoje/);
    expect(textoSync({ ...base, consentimentoAte: "2027-11-15T12:00:00Z" }, "2026-11-15", agora).aviso).toBeNull();
  });
});

describe("quando e gastosNovos", () => {
  it("formatos", () => {
    expect(quando("2026-11-10T20:00:00Z", "2026-11-15")).toBe("em 10/11 às 17:00");
    expect(gastosNovos(0)).toBe("nada novo");
    expect(gastosNovos(1)).toBe("1 lançamento novo");
  });
});

describe("textoBancos", () => {
  it("lista os bancos ligados", async () => {
    const { textoBancos } = await import("@/lib/sync-texto");
    expect(textoBancos([])).toBeNull();
    expect(textoBancos([{ banco: "Itaú", tipos: ["conta"] }, { banco: "Nubank", tipos: ["conta", "cartao"] }])).toBe("Itaú (conta) · Nubank (conta e cartão)");
  });
});
