import Link from "next/link";
import { cascata } from "@/components/cascata";
import type { Reserva } from "@/lib/metrics";
import { dataCurta, reais, reaisInteiros } from "@/lib/format";

function texto(r: Reserva) {
  if (r.metaCentavos === 0) return "Sem gastos fixos ainda para calcular a meta.";
  const base = `${reaisInteiros(r.atualCentavos)} de ${reaisInteiros(r.metaCentavos)}`;
  if (r.faltamMeses === 0) return `${base} · meta batida`;
  if (r.faltamMeses === null) return `${base} · guarde parte da sobra para avançar`;
  if (r.faltamMeses > 60) return `${base} · no ritmo atual, mais de 5 anos`;
  return `${base} · faltam ~${r.faltamMeses} ${r.faltamMeses === 1 ? "mês" : "meses"}`;
}

/** "− R$ 10,00 desde 12/11 (aplicações − resgates)": só na reserva automática antiga (antes das aplicações). */
function TextoMovimento({ baseData, movimento }: { baseData: string | null; movimento: number }) {
  if (movimento === 0) return null;
  const quando = baseData ? `desde ${dataCurta(baseData)}` : "pelos extratos";
  return (
    <span className="mt-1 block text-[13px] text-apagado">
      {movimento > 0 ? "+" : "−"} {reais(movimento)} {quando} (aplicações − resgates)
    </span>
  );
}

/** Reserva de emergência em 10 blocos (cada um = 10% da meta). O bloco inteiro abre a tela Reserva. */
export function ReservaBloco({ reserva, baseData = null, movimento = 0 }: { reserva: Reserva; mesesReserva?: number; baseData?: string | null; movimento?: number }) {
  return (
    <section aria-labelledby="reserva-titulo">
      <Link href="/reserva" aria-label="Ver reserva de emergência" className="group block rounded-campo">
        <span className="flex items-baseline justify-between">
          <span id="reserva-titulo" className="text-[17px] font-bold group-hover:underline group-hover:underline-offset-4">
            Reserva de emergência <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5">→</span>
          </span>
          <span className="valor text-[17px] font-bold">{reserva.pct}%</span>
        </span>
        <span className="mt-3 grid grid-cols-10 gap-[6px]" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className="h-[26px] overflow-hidden rounded-[4px] bg-vazio">
              {i < reserva.blocos && <span className="cascata-y block h-full bg-reserva" style={cascata(i, reserva.blocos, 180)} />}
            </span>
          ))}
        </span>
        <span className="mt-3 block text-[14px] text-apagado">
          {texto(reserva)}
          {reserva.atualCentavos === 0 && reserva.metaCentavos > 0 && (
            <span className="ml-1 font-semibold text-texto underline underline-offset-2">informar onde está o dinheiro</span>
          )}
        </span>
        <TextoMovimento baseData={baseData} movimento={movimento} />
      </Link>
    </section>
  );
}
