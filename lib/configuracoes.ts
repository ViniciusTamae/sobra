import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { cifrar, decifrar } from "@/lib/crypto";

/** Configurações do usuário, gravadas cifradas (cada chave com seu próprio contexto). */
export type Configuracoes = { mesesReserva: number; reservaAtualCentavos: number };

export const PADRAO: Configuracoes = { mesesReserva: 6, reservaAtualCentavos: 0 };

const CHAVES = { mesesReserva: "meses_reserva", reservaAtualCentavos: "reserva_atual_centavos" } as const;
const ctx = (chave: string) => `configuracoes.${chave}`;

export const alteracaoConfiguracoes = z
  .object({
    mesesReserva: z.number().int().min(1).max(24).optional(),
    reservaAtualCentavos: z.number().int().min(0).max(100_000_000_000).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "Nada para alterar");

export async function lerConfiguracoes(): Promise<Configuracoes> {
  const linhas = await db()<{ chave: string; valor_cifrado: string | null }[]>`select chave, valor_cifrado from configuracoes`;
  const r = { ...PADRAO };
  for (const [campo, chave] of Object.entries(CHAVES) as [keyof Configuracoes, string][]) {
    const l = linhas.find((x) => x.chave === chave);
    if (l?.valor_cifrado) {
      const n = Number(decifrar(l.valor_cifrado, ctx(chave)));
      if (Number.isSafeInteger(n)) r[campo] = n;
    }
  }
  return r;
}

export async function alterarConfiguracoes(mudancas: Partial<Configuracoes>): Promise<Configuracoes> {
  for (const [campo, valor] of Object.entries(mudancas) as [keyof Configuracoes, number][]) {
    const chave = CHAVES[campo];
    await db()`
      insert into configuracoes (chave, valor_cifrado) values (${chave}, ${cifrar(String(valor), ctx(chave))})
      on conflict (chave) do update set valor_cifrado = excluded.valor_cifrado`;
  }
  return lerConfiguracoes();
}
