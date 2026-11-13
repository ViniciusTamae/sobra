import { cascata } from "@/components/cascata";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import { preenchimentoBlocos, reaisTruncados, umaCasaDecimal } from "@/lib/reserva";

/** Um bloco por mês de custo fixo; enche de baixo para cima (o último na proporção). */
export function MonthsCovered({ mesesCobertos, mesesReserva, custoFixoMensal }: { mesesCobertos: number; mesesReserva: number; custoFixoMensal: number }) {
  const blocos = preenchimentoBlocos(mesesCobertos, mesesReserva);
  const n = umaCasaDecimal(mesesCobertos);
  const unidade = mesesCobertos === 1 ? "mês" : "meses";
  return (
    <section aria-labelledby="meses-cobertos">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="meses-cobertos" className="text-[15px] font-extrabold">
          Cobre <NumeroAnimado valor={mesesCobertos} formato="umaCasa" duracao={Math.min(1800, Math.max(1, Math.ceil(mesesCobertos)) * 280)} /> {unidade}
          <span className="hidden min-[760px]:inline"> de custo fixo</span>
        </h2>
        {custoFixoMensal > 0 && (
          <p className="text-[13px] text-apagado">
            <span className="min-[760px]:hidden">1 bloco</span>
            <span className="hidden min-[760px]:inline">cada bloco</span> = 1 mês (~{reaisTruncados(custoFixoMensal)})
          </p>
        )}
      </div>
      <div role="img" aria-label={`Reserva cobre ${n} de ${mesesReserva} meses`} className="mt-3 flex gap-2">
        {blocos.map((f, i) => (
          <div key={i} className="min-w-0 flex-1">
            <div className="flex h-8 items-end overflow-hidden rounded-[5px] bg-vazio min-[760px]:h-16">
              <div className="cascata-y w-full bg-reserva" style={{ height: `${f * 100}%`, ...cascata(i, blocos.length, 280) }} />
            </div>
            <p className="mt-1.5 text-center text-[12px] text-apagado">
              {i + 1}º<span className="hidden min-[760px]:inline"> mês</span>
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
