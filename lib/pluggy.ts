import "server-only";
import type { ContaPluggy, FaturaPluggy, TransacaoPluggy } from "@/lib/pluggy-mapa";

/**
 * Cliente do Pluggy (API REST), só no servidor. Só leitura: auth, item, contas, faturas e transações.
 *
 *   POST {base}/auth { clientId, clientSecret } → { apiKey }  (vale 2 h; guardada em memória)
 *   Depois: cabeçalho X-API-KEY.
 *
 * Os ids (item, contas, transações) nunca são logados nem gravados em claro.
 * Toda falha vira ErroPluggy com um código curto (é o que vai para a tabela sincronizacoes).
 */

export class ErroPluggy extends Error {
  constructor(public codigo: string) {
    super(`Pluggy: ${codigo}`);
  }
}

export type ItemPluggy = {
  id: string;
  status: string;
  executionStatus?: string | null;
  lastUpdatedAt?: string | null;
  consentExpiresAt?: string | null;
  error?: { code?: string | null } | null;
};

const base = () => process.env.PLUGGY_BASE_URL || "https://api.pluggy.ai";
const TEMPO_LIMITE = 20_000;

export function pluggyConfigurado(): boolean {
  return Boolean(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET && idsDosItens().length > 0);
}

/** PLUGGY_ITEM_ID: um id, ou vários separados por vírgula (um por banco conectado no Meu Pluggy). */
export function idsDosItens(): string[] {
  return (process.env.PLUGGY_ITEM_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

let chave: { valor: string; ate: number } | null = null;

async function pedir(caminho: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(`${base()}${caminho}`, { ...init, signal: AbortSignal.timeout(TEMPO_LIMITE), cache: "no-store" });
  } catch (e) {
    throw new ErroPluggy(e instanceof Error && e.name === "TimeoutError" ? "tempo" : "rede");
  }
}

async function apiKey(): Promise<string> {
  if (chave && chave.ate > Date.now()) return chave.valor;
  const res = await pedir("/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: process.env.PLUGGY_CLIENT_ID, clientSecret: process.env.PLUGGY_CLIENT_SECRET }),
  });
  if (!res.ok) throw new ErroPluggy(res.status === 401 || res.status === 403 ? "credenciais" : `auth_${res.status}`);
  const json = (await res.json().catch(() => null)) as { apiKey?: string } | null;
  if (!json?.apiKey) throw new ErroPluggy("auth_resposta");
  chave = { valor: json.apiKey, ate: Date.now() + 100 * 60_000 }; // 1h40 (a chave vale 2 h)
  return chave.valor;
}

async function obter<T>(caminho: string): Promise<T> {
  let res = await pedir(caminho, { headers: { "X-API-KEY": await apiKey() } });
  if (res.status === 401 || res.status === 403) {
    chave = null; // chave vencida antes da hora: pede outra uma vez
    res = await pedir(caminho, { headers: { "X-API-KEY": await apiKey() } });
  }
  if (!res.ok) throw new ErroPluggy(`http_${res.status}`);
  const json = await res.json().catch(() => null);
  if (json === null) throw new ErroPluggy("json");
  return json as T;
}

export const lerItem = (id: string) => obter<ItemPluggy>(`/items/${encodeURIComponent(id)}`);

export async function lerContas(itemId: string): Promise<ContaPluggy[]> {
  return (await obter<{ results?: ContaPluggy[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`)).results ?? [];
}

/** Faturas do cartão (para o mês de cada compra). Nem todo conector tem: sem faturas, segue sem elas. */
export async function lerFaturas(contaId: string): Promise<FaturaPluggy[]> {
  try {
    return (await obter<{ results?: FaturaPluggy[] }>(`/bills?accountId=${encodeURIComponent(contaId)}`)).results ?? [];
  } catch {
    return [];
  }
}

/** Transações de uma conta a partir de `desde` (AAAA-MM-DD), seguindo o cursor do /v2/transactions. */
export async function lerTransacoes(contaId: string, desde: string): Promise<TransacaoPluggy[]> {
  const todas: TransacaoPluggy[] = [];
  let caminho: string | null = `/v2/transactions?accountId=${encodeURIComponent(contaId)}&dateFrom=${desde}`;
  for (let paginas = 0; caminho && paginas < 50; paginas++) {
    const r: { results?: TransacaoPluggy[]; next?: string | null } = await obter(caminho);
    todas.push(...(r.results ?? []));
    // `next` vem como "?accountId=…&after=…" (anexar ao caminho) ou só o cursor
    caminho = r.next ? (r.next.startsWith("?") ? `/v2/transactions${r.next}` : `/v2/transactions?accountId=${encodeURIComponent(contaId)}&dateFrom=${desde}&after=${encodeURIComponent(r.next)}`) : null;
  }
  return todas;
}

/** Só para os testes: esquece a chave guardada. */
export function _esquecerChave() {
  chave = null;
}
