import "server-only";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { hojeSP } from "@/lib/format";
import { mesAnterior, reserva as reservaDoMes } from "@/lib/metrics";
import { listarPosicoes, trazerReservaAntiga } from "@/lib/reserva-db";
import { resumoReserva, ritmoMensal, type ResumoReserva } from "@/lib/reserva";
import { mesProvisorio } from "@/lib/resumo";
import { listarMeses } from "@/lib/transacoes";

/**
 * Tudo que a tela Reserva mostra. A meta é a mesma da aba Mês (meses × custo fixo médio, lib/metrics.ts);
 * o ritmo é a média da sobra dos 3 últimos meses fechados.
 */
export async function lerReserva(mesHoje = hojeSP().slice(0, 7)): Promise<ResumoReserva> {
  let cfg = await lerConfiguracoes();
  if (!cfg.usaPosicoes && cfg.reservaAtualCentavos > 0) {
    await trazerReservaAntiga(cfg.reservaBaseCentavos, cfg.reservaBaseData);
    cfg = await lerConfiguracoes();
  }
  const [posicoes, transacoes] = await Promise.all([listarPosicoes(), listarMeses(mesAnterior(mesHoje, 6), mesHoje)]);
  const res = reservaDoMes(transacoes, mesHoje, cfg.mesesReserva, cfg.reservaAtualCentavos, cfg.metaReservaCentavos);
  const ritmo = ritmoMensal(transacoes, mesHoje);
  const provisorios = (await Promise.all(ritmo.meses.map(async (m) => ((await mesProvisorio(m)) ? m : null)))).filter((m): m is string => m !== null);
  return resumoReserva({
    posicoes,
    metaCentavos: res.metaCentavos,
    metaCalculadaCentavos: res.metaCalculadaCentavos,
    metaDigitada: res.metaDigitada,
    mesesReserva: cfg.mesesReserva,
    ritmoMensalCentavos: ritmo.ritmoCentavos,
    mesesProvisorios: provisorios.sort(),
    mesHoje,
  });
}
