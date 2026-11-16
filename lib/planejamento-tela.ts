import "server-only";
import { listarMeses } from "@/lib/transacoes";
import { faturaDoMes } from "@/lib/resumo";
import { parcelasDoBanco, saldosDasContas } from "@/lib/sync";
import { mesMais } from "@/lib/reserva";
import {
  comprometidoPorMes,
  detectarRecorrentes,
  projetarParcelas,
  projetarSaldo,
  totalDaFatura,
  type MesComprometido,
  type Recorrente,
  type SaldoProjetado,
} from "@/lib/planejamento";

export type Planejamento = {
  comprometido: MesComprometido[];
  /** De onde vieram as parcelas: do banco (exatas) ou projetadas pelas faturas importadas. */
  parcelasDoBanco: boolean;
  recorrentes: Recorrente[];
  totalRecorrentesCentavos: number;
  saldo: SaldoProjetado | null;
};

/** Tudo do bloco "Próximos meses" (aba Mês, no mês de hoje). */
export async function lerPlanejamento(hoje: string): Promise<Planejamento> {
  const mesHoje = hoje.slice(0, 7);
  const [lista, doBanco, saldos, fatura] = await Promise.all([
    listarMeses(mesMais(mesHoje, -6), mesMais(mesHoje, 2)),
    parcelasDoBanco(),
    saldosDasContas(),
    faturaDoMes(mesHoje),
  ]);
  const recorrentes = detectarRecorrentes(lista, mesHoje);
  const conhecidos = saldos.filter((s) => s.saldoCentavos !== null);
  const paga = lista.some((t) => t.contaTipo === "conta" && t.mes === mesHoje && t.ignorarNoTotal && !t.entreContas && /PAGAMENTO DE FATURA/i.test(t.descricaoOriginal));
  return {
    comprometido: comprometidoPorMes(doBanco, projetarParcelas(lista), mesHoje),
    parcelasDoBanco: doBanco.length > 0,
    recorrentes,
    totalRecorrentesCentavos: recorrentes.reduce((s, r) => s + r.centavos, 0),
    saldo: conhecidos.length
      ? projetarSaldo(
          conhecidos.reduce((s, c) => s + c.saldoCentavos!, 0),
          fatura ? { vencimento: fatura.vencimento, centavos: totalDaFatura(lista, mesHoje), paga } : null,
          recorrentes,
          hoje,
        )
      : null,
  };
}
