import { NumeroAnimado } from "@/components/NumeroAnimado";
import { reaisTruncados } from "@/lib/reserva";

/** "Guardado" + valor grande + "de R$ meta · X% da meta" (computador acrescenta "· faltam R$ …"). */
export function ReservaHero({ guardado, meta, pct, falta }: { guardado: number; meta: number; pct: number; falta: number }) {
  return (
    <section aria-labelledby="guardado">
      <h2 id="guardado" className="text-[15px] text-apagado">Guardado</h2>
      <p className="num-grande mt-1 text-[64px] leading-[0.95] min-[760px]:text-[104px]">
        <NumeroAnimado valor={guardado} formato="reaisTruncados" />
      </p>
      <p className="mt-3 text-[15px] text-apagado">
        {meta > 0 ? (
          <>
            de {reaisTruncados(meta)} · <strong className="text-texto">
              <NumeroAnimado valor={pct} formato="inteiro" />% da meta
            </strong>
            {falta > 0 && <span className="hidden min-[760px]:inline"> · faltam {reaisTruncados(falta)}</span>}
          </>
        ) : (
          "Sem gastos fixos ainda para calcular a meta."
        )}
      </p>
    </section>
  );
}
