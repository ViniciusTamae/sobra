import "server-only";
import { z } from "zod";
import { gravarChave, lerChave } from "@/lib/chaves";
import { movimentoReserva, totalDasPosicoes, usaPosicoes } from "@/lib/reserva-db";
import { hojeSP } from "@/lib/format";

/**
 * Configurações do usuário, gravadas cifradas (cada chave com seu próprio contexto).
 *
 * Reserva automática: você informa quanto tem guardado (o "ponto de partida", com a data de hoje);
 * depois disso cada Aplicação (RDB, caixinha) soma e cada Resgate subtrai, pelos extratos importados
 * com data posterior ao ponto de partida.
 *
 * Depois que a tela Reserva ganha a primeira aplicação (lib/reserva-db.ts), o guardado passa a ser a soma
 * das aplicações (a que recebe o extrato continua somando aplicações/resgates sozinha) e o ponto de partida
 * antigo deixa de valer.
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
  /** true quando o guardado vem das aplicações da tela Reserva. */
  usaPosicoes: boolean;
  /** Meta escrita pela pessoa (centavos); null = meses × custo fixo médio. */
  metaReservaCentavos: number | null;
};

/** O valor guardado agora se edita aplicação por aplicação, na tela Reserva. */
export class ReservaEmPosicoes extends Error {}

const CHAVES = {
  mesesReserva: "meses_reserva",
  reservaBase: "reserva_atual_centavos",
  reservaBaseData: "reserva_base_data",
  metaReserva: "meta_reserva_centavos",
} as const;

export const alteracaoConfiguracoes = z
  .object({
    mesesReserva: z.number().int().min(1).max(24).optional(),
    /** Quanto está guardado hoje: vira o novo ponto de partida. */
    reservaAtualCentavos: z.number().int().min(0).max(100_000_000_000).optional(),
    /** Meta escrita pela pessoa; null volta para o cálculo automático (meses × custo fixo). */
    metaReservaCentavos: z.number().int().min(100).max(100_000_000_000).nullable().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "Nada para alterar");

export async function lerConfiguracoes(): Promise<Configuracoes> {
  const [meses, base, baseData, posicoes, metaTexto] = await Promise.all([
    lerChave(CHAVES.mesesReserva),
    lerChave(CHAVES.reservaBase),
    lerChave(CHAVES.reservaBaseData),
    usaPosicoes(),
    lerChave(CHAVES.metaReserva),
  ]);
  const n = (v: string | null, padrao: number) => (v !== null && Number.isSafeInteger(Number(v)) ? Number(v) : padrao);
  const mesesReserva = n(meses, 6);
  const metaReservaCentavos = metaTexto ? n(metaTexto, 0) || null : null;
  if (posicoes) {
    return {
      mesesReserva,
      reservaAtualCentavos: await totalDasPosicoes(),
      reservaBaseCentavos: 0,
      reservaBaseData: null,
      movimentoReservaCentavos: 0,
      usaPosicoes: true,
      metaReservaCentavos,
    };
  }
  const reservaBaseCentavos = n(base, 0);
  const reservaBaseData = baseData && /^\d{4}-\d{2}-\d{2}$/.test(baseData) ? baseData : null;
  const movimento = await movimentoReserva(reservaBaseData);
  return {
    mesesReserva,
    reservaAtualCentavos: Math.max(0, reservaBaseCentavos + movimento),
    reservaBaseCentavos,
    reservaBaseData,
    movimentoReservaCentavos: movimento,
    usaPosicoes: false,
    metaReservaCentavos,
  };
}

export async function alterarConfiguracoes(mudancas: z.infer<typeof alteracaoConfiguracoes>): Promise<Configuracoes> {
  if (mudancas.reservaAtualCentavos !== undefined && (await usaPosicoes())) throw new ReservaEmPosicoes();
  if (mudancas.mesesReserva !== undefined) await gravarChave(CHAVES.mesesReserva, String(mudancas.mesesReserva));
  // "" = sem meta escrita (volta para o cálculo automático)
  if (mudancas.metaReservaCentavos !== undefined) await gravarChave(CHAVES.metaReserva, mudancas.metaReservaCentavos === null ? "" : String(mudancas.metaReservaCentavos));
  if (mudancas.reservaAtualCentavos !== undefined) {
    // O valor informado é o de hoje: movimentos até hoje já estão dentro dele.
    await gravarChave(CHAVES.reservaBase, String(mudancas.reservaAtualCentavos));
    await gravarChave(CHAVES.reservaBaseData, hojeSP());
  }
  return lerConfiguracoes();
}
