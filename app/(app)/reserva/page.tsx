import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { lerReserva } from "@/lib/reserva-tela";
import { iaLigada } from "@/lib/ai";
import { ComoGuardarMais } from "@/components/reserva/ComoGuardarMais";
import { AddContributionSheet } from "@/components/reserva/AddContributionSheet";
import { EditarMeta } from "@/components/reserva/EditarMeta";
import { MonthsCovered } from "@/components/reserva/MonthsCovered";
import { PositionsList } from "@/components/reserva/PositionsList";
import { ProjecaoCelular, ProjectionPanel, SimuladorProvider } from "@/components/reserva/ProjectionPanel";
import { ProjectionChart } from "@/components/reserva/ProjectionChart";
import { ReservaHero } from "@/components/reserva/ReservaHero";
import { ReserveTip } from "@/components/reserva/ReserveTip";

export const metadata: Metadata = { title: "Reserva · Sobra" };

async function Conteudo() {
  await connection(); // dados do banco e "hoje": sempre na hora do pedido
  const r = await lerReserva();
  const aAplicar = r.posicoes.filter((p) => p.status === "a_aplicar" && p.saldoCentavos > 0);
  const meta = { metaCentavos: r.metaCentavos, metaCalculadaCentavos: r.metaCalculadaCentavos, metaDigitada: r.metaDigitada, meses: r.mesesReserva };
  return (
    <>
      {/* Celular: volta para o Mês e edita a meta (no computador ficam no cabeçalho) */}
      <nav aria-label="Reserva" className="flex items-center justify-between min-[760px]:hidden">
        <VoltarMes />
        <EditarMeta {...meta} variante="link" />
      </nav>
      <header className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 min-[760px]:mt-0">
        <h1 className="num-grande text-[30px] leading-none min-[760px]:text-[48px]">Reserva de emergência</h1>
        <div className="hidden shrink-0 items-center gap-3 min-[760px]:flex">
          <EditarMeta {...meta} variante="botao" />
          <AddContributionSheet posicoes={r.posicoes} variante="topo" />
        </div>
      </header>

      <SimuladorProvider
        dados={{
          guardadoCentavos: r.guardadoCentavos,
          metaCentavos: r.metaCentavos,
          ritmoMensalCentavos: r.ritmoMensalCentavos,
          mesHoje: r.mesHoje,
          simulacoes: r.simulacoes,
          mesesCobertos: r.mesesCobertos,
          mesesProvisorios: r.mesesProvisorios,
          projecao: r.projecao,
          nomeAAplicar: aAplicar.length === 1 ? aAplicar[0].nome : null,
        }}
      >
        <div className="mt-5 flex flex-wrap gap-x-12 gap-y-[14px] min-[760px]:mt-8 min-[760px]:gap-y-8">
          <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-[14px] min-[760px]:gap-8">
            <ReservaHero guardado={r.guardadoCentavos} meta={r.metaCentavos} pct={r.pctMeta} falta={r.faltaCentavos} />
            <MonthsCovered mesesCobertos={r.mesesCobertos} mesesReserva={r.mesesReserva} custoFixoMensal={r.custoFixoMensalCentavos} />
            <PositionsList posicoes={r.posicoes} />
          </div>
          <div className="flex min-w-0 flex-[2_1_300px] flex-col gap-[14px] min-[760px]:gap-6">
            <ProjectionPanel />
            <ReserveTip posicoes={r.posicoes} aAplicar={r.aAplicarCentavos} pctSoAplicado={r.pctMetaSoAplicado} pctMeta={r.pctMeta} meta={r.metaCentavos} />
            <ProjecaoCelular />
          </div>
        </div>
        <ProjectionChart />
      </SimuladorProvider>

      <div className="mt-8 max-w-[760px]">
        <ComoGuardarMais iaLigada={iaLigada()} />
      </div>

      {/* Celular: espaço para o botão fixo acima da barra de baixo */}
      <div className="h-20 min-[760px]:hidden" aria-hidden="true" />
      <AddContributionSheet posicoes={r.posicoes} variante="fixo" />
    </>
  );
}

function VoltarMes() {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-[17px] font-bold">
      <span aria-hidden="true">←</span> Mês
    </Link>
  );
}

/** Esqueleto: blocos e linhas em "vazio", sem animação chamativa. */
function Carregando() {
  return (
    <div aria-busy="true" aria-label="Carregando a reserva" className="mt-6 flex flex-col gap-4 min-[760px]:mt-0">
      <div className="h-10 w-3/4 max-w-[520px] rounded-[6px] bg-vazio" />
      <div className="h-20 w-1/2 max-w-[420px] rounded-[6px] bg-vazio" />
      <div className="flex max-w-[640px] gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-8 flex-1 rounded-[5px] bg-vazio min-[760px]:h-16" />
        ))}
      </div>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="h-5 max-w-[640px] rounded-[4px] bg-vazio" />
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <div data-tela="reserva">
      <Suspense
        fallback={
          <>
            <div className="min-[760px]:hidden">
              <VoltarMes />
            </div>
            <Carregando />
          </>
        }
      >
        <Conteudo />
      </Suspense>
    </div>
  );
}
