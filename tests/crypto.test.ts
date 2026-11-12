import { beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  ErroCripto,
  cifrar,
  cifrarCentavos,
  decifrar,
  decifrarCentavos,
  gerarChave,
  hmac,
} from "@/lib/crypto";

const CHAVE = randomBytes(32).toString("base64");

beforeEach(() => {
  process.env.DATA_ENCRYPTION_KEY = CHAVE;
});

describe("cifrar / decifrar", () => {
  it("volta ao texto original, inclusive com acentos", () => {
    const c = cifrar("PAG*JOSEMARIA — pão de queijo", "transacoes.descricao");
    expect(decifrar(c, "transacoes.descricao")).toBe("PAG*JOSEMARIA — pão de queijo");
  });

  it("o valor cifrado não contém o texto original", () => {
    const c = cifrar("IFOOD RESTAURANTE", "transacoes.descricao");
    expect(c).not.toContain("IFOOD");
    expect(c).toMatch(/^v1\.[\w-]+\.[\w-]*\.[\w-]+$/);
  });

  it("o mesmo texto cifrado duas vezes dá resultados diferentes (IV aleatório)", () => {
    expect(cifrar("UBER", "x")).not.toBe(cifrar("UBER", "x"));
  });

  it("valor alterado não decifra", () => {
    const c = cifrar("4500", "transacoes.valor");
    const [v, iv, dados, tag] = c.split(".");
    const adulterado = Buffer.from(dados, "base64url");
    adulterado[0] ^= 1;
    expect(() => decifrar([v, iv, adulterado.toString("base64url"), tag].join("."), "transacoes.valor")).toThrow(ErroCripto);
  });

  it("valor copiado para outra coluna (outro contexto) não decifra", () => {
    const c = cifrar("-4590", "transacoes.valor");
    expect(() => decifrar(c, "configuracoes.reserva_atual_centavos")).toThrow(ErroCripto);
  });

  it("com outra chave não decifra", () => {
    const c = cifrar("segredo", "x");
    process.env.DATA_ENCRYPTION_KEY = gerarChave();
    expect(() => decifrar(c, "x")).toThrow(ErroCripto);
  });

  it("recusa formato inválido", () => {
    expect(() => decifrar("texto puro", "x")).toThrow(ErroCripto);
    expect(() => decifrar("v2.a.b.c", "x")).toThrow(ErroCripto);
  });
});

describe("chave", () => {
  it("sem chave configurada, falha em vez de gravar em claro", () => {
    delete process.env.DATA_ENCRYPTION_KEY;
    expect(() => cifrar("x", "x")).toThrow(/DATA_ENCRYPTION_KEY/);
  });

  it("chave com tamanho errado é recusada", () => {
    process.env.DATA_ENCRYPTION_KEY = Buffer.from("curta").toString("base64");
    expect(() => cifrar("x", "x")).toThrow(/32 bytes/);
  });

  it("gerarChave produz 32 bytes aleatórios", () => {
    const a = gerarChave();
    expect(Buffer.from(a, "base64")).toHaveLength(32);
    expect(gerarChave()).not.toBe(a);
  });
});

describe("centavos", () => {
  it("guarda inteiros negativos e positivos", () => {
    expect(decifrarCentavos(cifrarCentavos(-4590, "v"), "v")).toBe(-4590);
    expect(decifrarCentavos(cifrarCentavos(450000, "v"), "v")).toBe(450000);
  });

  it("recusa valor quebrado (centavos são sempre inteiros)", () => {
    expect(() => cifrarCentavos(45.9, "v")).toThrow(ErroCripto);
  });
});

describe("hmac", () => {
  it("é determinístico e não revela o texto", () => {
    const a = hmac("2026-10-03|IFOOD|-4590|1", "transacoes.hash");
    expect(a).toBe(hmac("2026-10-03|IFOOD|-4590|1", "transacoes.hash"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("muda com o contexto e com a chave", () => {
    const a = hmac("IFOOD", "regras.padrao");
    expect(hmac("IFOOD", "outro")).not.toBe(a);
    process.env.DATA_ENCRYPTION_KEY = gerarChave();
    expect(hmac("IFOOD", "regras.padrao")).not.toBe(a);
  });
});
