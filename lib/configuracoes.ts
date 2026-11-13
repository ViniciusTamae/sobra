import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { cifrar, decifrar, decifrarCentavos } from "@/lib/crypto";
import { ehMovimentoInvestimento } from "@/lib/parse/normalize";
import { hojeSP } from "@/lib/format";

/**
 * Configurações do usuário, gravadas cifradas (cada chave com seu próprio contexto).
 *
 * Reserva automática: você informa quanto tem guardado (o "ponto de partida", com a data de hoje);
 * depois disso cada Aplicação (RDB, caixinha) soma e cada Resgate subtrai, pelos extratos importados
 * com data posterior ao ponto de partida.
 */
export type Configuracoes = {
  mesesReserva: number;
  /** Guardado hoje = ponto de partida + aplicações − resgates depois dele. */
  reservaAtualCentavos: number;
  reservaBaseCentavos: number;
  /** AAAA-MM-DD do ponto de partida; null = nunca informado (conta desde o começo). */
  reservaBaseData: string | null;
  /** Aplicações − resgates depois do ponto de partida (pode ser negativo). */
  movimentoReservaCentavos: number;
};

const CHAVES = { mesesReserva: "meses_reserva", reservaBase: "reserva_atual_centavos", reservaBaseData: "reserva_base_data" } as const;
const ctx = (chave: string) => `configuracoes.${chave}`;

export const alteracaoConfiguracoes = z
  .object({
    mesesReserva: z.number().int().min(1).max(24).optional(),
    /** Quanto está guardado hoje: vira o novo ponto de partida. */
    reservaAtualCentavos: z.number().int().min(0).max(100_000_000_000).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "Nada para alterar");

async function lerChave(chave: string): Promise<string | null> {
  const [l] = await db()<{ valor_cifrado: string | null }[]>`select valor_cifrado from configuracoes where chave = ${chave}`;
  return l?.valor_cifrado ? decifrar(l.valor_cifrado, ctx(chave)) : null;
}

async function gravarChave(chave: string, valor: string) {
  await db()`
    insert into configuracoes (chave, valor_cifrado) values (${chave}, ${cifrar(valor, ctx(chave))})
    on conflict (chave) do update set valor_cifrado = excluded.valor_cifrado`;
}

/** Aplicações (saída da conta → reserva sobe) e resgates (entrada na conta → reserva desce) depois de `desde`. */
async function movimentoReserva(desde: string | null): Promise<number> {
  const linhas = await db()<{ descricao_original_cifrada: string; valor_cifrado: string }[]>`
    select t.descricao_original_cifrada, t.valor_cifrado
      from transacoes t join contas c on c.id = t.conta_id
     where t.ignorar_no_total and c.tipo = 'conta' and (${desde}::date is null or t.data > ${desde}::date)`;
  let total = 0;
  for (const l of linhas) {
    if (!ehMovimentoInvestimento(decifrar(l.descricao_original_cifrada, "transacoes.descricao_original"))) continue;
    total -= decifrarCentavos(l.valor_cifrado, "transacoes.valor");
  }
  return total;
}

export async function lerConfiguracoes(): Promise<Configuracoes> {
  const [meses, base, baseData] = await Promise.all([lerChave(CHAVES.mesesReserva), lerChave(CHAVES.reservaBase), lerChave(CHAVES.reservaBaseData)]);
  const n = (v: string | null, padrao: number) => (v !== null && Number.isSafeInteger(Number(v)) ? Number(v) : padrao);
  const reservaBaseCentavos = n(base, 0);
  const reservaBaseData = baseData && /^\d{4}-\d{2}-\d{2}$/.test(baseData) ? baseData : null;
  const movimento = await movimentoReserva(reservaBaseData);
  return {
    mesesReserva: n(meses, 6),
    reservaAtualCentavos: Math.max(0, reservaBaseCentavos + movimento),
    reservaBaseCentavos,
    reservaBaseData,
    movimentoReservaCentavos: movimento,
  };
}

export async function alterarConfiguracoes(mudancas: z.infer<typeof alteracaoConfiguracoes>): Promise<Configuracoes> {
  if (mudancas.mesesReserva !== undefined) await gravarChave(CHAVES.mesesReserva, String(mudancas.mesesReserva));
  if (mudancas.reservaAtualCentavos !== undefined) {
    // O valor informado é o de hoje: movimentos até hoje já estão dentro dele.
    await gravarChave(CHAVES.reservaBase, String(mudancas.reservaAtualCentavos));
    await gravarChave(CHAVES.reservaBaseData, hojeSP());
  }
  return lerConfiguracoes();
}
