import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Criptografia dos dados do Sobra (docs/SPEC.md, "Segurança dos dados").
 *
 * - Uma chave mestra de 32 bytes em DATA_ENCRYPTION_KEY (base64), só no servidor.
 * - Dela saem, por HKDF-SHA256, duas chaves independentes: uma para cifrar (AES-256-GCM)
 *   e outra para HMAC (deduplicação e busca exata sem revelar o conteúdo).
 * - Formato cifrado: "v1.<iv>.<dados>.<tag>" (base64url). O "v1" permite trocar de chave no futuro.
 * - Cada valor é amarrado ao seu lugar (ex.: "transacoes.valor") pelo AAD do GCM: um valor
 *   cifrado copiado para outra coluna não decifra.
 */

const VERSAO = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

type Chaves = { cifra: Buffer; hmac: Buffer };
let cache: { raw: string; chaves: Chaves } | undefined;

export class ErroCripto extends Error {}

function chaves(): Chaves {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (cache && cache.raw === raw) return cache.chaves;
  if (!raw) throw new ErroCripto("DATA_ENCRYPTION_KEY não configurada.");

  const mestra = Buffer.from(raw, "base64");
  if (mestra.length !== 32) {
    throw new ErroCripto("DATA_ENCRYPTION_KEY precisa ter 32 bytes em base64 (gere com `npm run gerar-chave`).");
  }
  const derivar = (uso: string) =>
    Buffer.from(hkdfSync("sha256", mestra, Buffer.from("sobra"), Buffer.from(uso), 32));

  const c = { cifra: derivar("sobra/aes-256-gcm/v1"), hmac: derivar("sobra/hmac-sha256/v1") };
  cache = { raw, chaves: c };
  return c;
}

/** Cifra um texto. `contexto` identifica o lugar do valor (ex.: "transacoes.descricao"). */
export function cifrar(texto: string, contexto: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", chaves().cifra, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(contexto, "utf8"));
  const dados = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSAO, iv.toString("base64url"), dados.toString("base64url"), tag.toString("base64url")].join(".");
}

/** Decifra; lança ErroCripto se o valor foi alterado, é de outro contexto ou de outra chave. */
export function decifrar(cifrado: string, contexto: string): string {
  const partes = cifrado.split(".");
  if (partes.length !== 4 || partes[0] !== VERSAO) throw new ErroCripto("Formato cifrado inválido.");
  const [, ivB64, dadosB64, tagB64] = partes;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new ErroCripto("Formato cifrado inválido.");

  try {
    const decipher = createDecipheriv("aes-256-gcm", chaves().cifra, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(contexto, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(dadosB64, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new ErroCripto("Não foi possível decifrar (dado alterado, contexto ou chave errados).");
  }
}

/** Valores em centavos (inteiros). */
export function cifrarCentavos(centavos: number, contexto: string): string {
  if (!Number.isSafeInteger(centavos)) throw new ErroCripto("Centavos precisam ser um inteiro.");
  return cifrar(String(centavos), contexto);
}

export function decifrarCentavos(cifrado: string, contexto: string): number {
  const texto = decifrar(cifrado, contexto);
  if (!/^-?\d+$/.test(texto)) throw new ErroCripto("Valor decifrado não é um inteiro.");
  return Number(texto);
}

/** HMAC-SHA256 em hex: igual para a mesma entrada, sem revelar o conteúdo. */
export function hmac(texto: string, contexto: string): string {
  return createHmac("sha256", chaves().hmac).update(contexto).update("\u0000").update(texto, "utf8").digest("hex");
}

/** Gera uma chave mestra nova (32 bytes em base64). */
export function gerarChave(): string {
  return randomBytes(32).toString("base64");
}
