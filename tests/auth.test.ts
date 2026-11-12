import { describe, expect, it } from "vitest";
import { isAllowedEmail, isPublicPath, parseAllowedEmails, safeNextPath } from "@/lib/auth";

describe("parseAllowedEmails", () => {
  it("separa por vírgula, tira espaços e normaliza para minúsculas", () => {
    expect(parseAllowedEmails(" Eu@Gmail.com , outro@x.com,,")).toEqual(["eu@gmail.com", "outro@x.com"]);
  });

  it("sem variável, lista vazia", () => {
    expect(parseAllowedEmails(undefined)).toEqual([]);
    expect(parseAllowedEmails("")).toEqual([]);
  });
});

describe("isAllowedEmail", () => {
  const lista = "eu@gmail.com";

  it("aceita o e-mail da lista, sem diferenciar maiúsculas", () => {
    expect(isAllowedEmail("eu@gmail.com", lista)).toBe(true);
    expect(isAllowedEmail(" EU@Gmail.com ", lista)).toBe(true);
  });

  it("recusa e-mail fora da lista, mesmo parecido", () => {
    expect(isAllowedEmail("intruso@gmail.com", lista)).toBe(false);
    expect(isAllowedEmail("eu@gmail.com.br", lista)).toBe(false);
    expect(isAllowedEmail("xeu@gmail.com", lista)).toBe(false);
  });

  it("falha fechada: sem lista ou sem e-mail, ninguém entra", () => {
    expect(isAllowedEmail("eu@gmail.com", undefined)).toBe(false);
    expect(isAllowedEmail("eu@gmail.com", "")).toBe(false);
    expect(isAllowedEmail(null, lista)).toBe(false);
    expect(isAllowedEmail("", lista)).toBe(false);
  });
});

describe("isPublicPath", () => {
  it("só /entrar e /auth/* abrem sem sessão", () => {
    expect(isPublicPath("/entrar")).toBe(true);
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
