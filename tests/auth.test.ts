import { describe, expect, it } from "vitest";
import { isPublicPath, normalizarEmail, safeNextPath } from "@/lib/auth";

describe("normalizarEmail", () => {
  it("tira espaços e passa para minúsculas", () => {
    expect(normalizarEmail(" Eu@Gmail.com ")).toBe("eu@gmail.com");
  });

  it("vazio vira null", () => {
    expect(normalizarEmail("")).toBeNull();
    expect(normalizarEmail("   ")).toBeNull();
    expect(normalizarEmail(null)).toBeNull();
    expect(normalizarEmail(undefined)).toBeNull();
  });
});

describe("isPublicPath", () => {
  it("só /entrar, /auth/* e /api/sync (que exige o CRON_SECRET) abrem sem sessão", () => {
    expect(isPublicPath("/entrar")).toBe(true);
    expect(isPublicPath("/api/sync")).toBe(true);
    expect(isPublicPath("/api/sync/outra")).toBe(false);
    expect(isPublicPath("/api/syncx")).toBe(false);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/gastos")).toBe(false);
    expect(isPublicPath("/api/transacoes")).toBe(false);
    expect(isPublicPath("/entrar-falso")).toBe(false);
    expect(isPublicPath("/authx")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("aceita caminhos internos", () => {
    expect(safeNextPath("/gastos")).toBe("/gastos");
  });

  it("bloqueia redirecionamento para fora", () => {
    expect(safeNextPath("https://site-malicioso.com")).toBe("/");
    expect(safeNextPath("//site-malicioso.com")).toBe("/");
    expect(safeNextPath("/\\site-malicioso.com")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});
