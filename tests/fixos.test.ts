import { describe, expect, it } from "vitest";
import { marcadoComoFixo, padraoDoFixo } from "@/lib/fixos";
import { normalizarDescricao } from "@/lib/parse/normalize";

describe("marca de gasto fixo", () => {
  it("o padrão tira prefixos genéricos; no Pix fica só o nome", () => {
    expect(padraoDoFixo("Pag*Operadora Exemplo")).toBe("OPERADORA EXEMPLO");
    expect(padraoDoFixo("Compra no débito - INTERNET EXEMPLO")).toBe("INTERNET EXEMPLO");
    expect(padraoDoFixo("Transferência enviada pelo Pix - Fulano Exemplo - •••.000.000-•• - BANCO X")).toBe("FULANO EXEMPLO");
  });

  it("descrição curta demais usa a descrição inteira", () => {
    expect(padraoDoFixo("PG X")).toBe("PG X");
  });

  it("casa os iguais (inclusive com prefixo diferente) e não casa trecho de palavra", () => {
    const fixos = [{ padrao: padraoDoFixo("Pag*Operadora Exemplo") }];
    expect(marcadoComoFixo(normalizarDescricao("Operadora Exemplo"), fixos)).toBe(true);
    expect(marcadoComoFixo(normalizarDescricao("PG *OPERADORA EXEMPLO 11/2026"), fixos)).toBe(true);
    expect(marcadoComoFixo(normalizarDescricao("SUPEROPERADORA EXEMPLOS"), fixos)).toBe(false);
    expect(marcadoComoFixo(normalizarDescricao("Outra loja"), [])).toBe(false);
  });
});
