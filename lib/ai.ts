import "server-only";

/**
 * Cliente de IA (Cloudflare Workers AI pela API REST), isolado aqui para poder trocar de provedor.
 *
 *   POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/run/{modelo}
 *   Authorization: Bearer {TOKEN}
 *   { messages, response_format: { type: "json_schema", json_schema }, max_tokens, temperature }
 *   → { result: { response: <objeto ou texto JSON> }, success, errors }
 *
 * Nada aqui decide O QUE vai para a IA: quem chama já filtrou (lib/privacidade.ts).
 * Toda falha vira ErroIA; quem chama cai num caminho sem IA e o app continua funcionando.
 */

/**
 * 70B: testado com descrições reais de lojas brasileiras, acertou onde o 8B errou com 100% de
 * certeza (ex.: posto → Mercado, Netflix → Lazer). Gasta mais cota, mas o volume é pequeno.
 */
export const MODELO_PADRAO = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export class ErroIA extends Error {
  constructor(
    public motivo: "desligada" | "http" | "cota" | "json" | "rede" | "tempo",
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export function iaLigada(): boolean {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN);
}

type Mensagem = { role: "system" | "user" | "assistant"; content: string };

/**
 * Pede uma resposta em JSON que siga o schema. Devolve o objeto (ainda não validado: valide com zod).
 * Tenta de novo uma vez em falha temporária (rede, 5xx, "JSON Mode couldn't be met").
 */
export async function gerarJson(mensagens: Mensagem[], schema: object, opcoes: { maxTokens?: number; temperatura?: number } = {}): Promise<unknown> {
  const conta = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  if (!conta || !token) throw new ErroIA("desligada", "IA não configurada (CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AI_TOKEN).");
  const modelo = process.env.AI_MODEL || MODELO_PADRAO;
  const base = process.env.CLOUDFLARE_AI_BASE_URL || "https://api.cloudflare.com/client/v4";
  const url = `${base}/accounts/${encodeURIComponent(conta)}/ai/run/${modelo}`;
  const corpo = JSON.stringify({
    messages: mensagens,
    response_format: { type: "json_schema", json_schema: schema },
    max_tokens: opcoes.maxTokens ?? 1024,
    temperature: opcoes.temperatura ?? 0.2,
  });

  let ultimoErro: ErroIA | undefined;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      return await chamar(url, token, corpo);
    } catch (e) {
      ultimoErro = e instanceof ErroIA ? e : new ErroIA("rede", String(e));
      if (ultimoErro.motivo === "cota" || ultimoErro.motivo === "desligada") break; // não adianta repetir
    }
  }
  throw ultimoErro!;
}

async function chamar(url: string, token: string, corpo: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: corpo,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    const tempo = e instanceof Error && e.name === "TimeoutError";
    throw new ErroIA(tempo ? "tempo" : "rede", tempo ? "A IA demorou demais." : "Falha de rede ao chamar a IA.");
  }

  const texto = await res.text();
  if (res.status === 429 || /neurons|quota|rate limit/i.test(res.ok ? "" : texto)) throw new ErroIA("cota", "Cota da IA esgotada por hoje.");
  if (!res.ok) throw new ErroIA("http", `IA respondeu ${res.status}.`);

  let json: { success?: boolean; result?: { response?: unknown }; errors?: { message?: string }[] };
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErroIA("json", "Resposta da IA não é JSON.");
  }
  if (json.success === false) {
    const msg = json.errors?.map((e) => e.message).join("; ") ?? "erro";
    throw new ErroIA(/JSON Mode/i.test(msg) ? "json" : "http", `IA recusou: ${msg}`);
  }
  const resposta = json.result?.response;
  if (resposta && typeof resposta === "object") return resposta;
  if (typeof resposta === "string") {
    try {
      return JSON.parse(resposta);
    } catch {
      throw new ErroIA("json", "A IA não devolveu JSON válido.");
    }
  }
  throw new ErroIA("json", "Resposta da IA vazia.");
}
