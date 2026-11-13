import { reaisTruncados, type Posicao } from "@/lib/reserva";

/** Dica: só aparece quando há dinheiro "a aplicar". Números calculados pelo app (nenhum vem da IA). */
export function ReserveTip({ posicoes, aAplicar, pctSoAplicado, pctMeta, meta }: { posicoes: Posicao[]; aAplicar: number; pctSoAplicado: number; pctMeta: number; meta: number }) {
  const paradas = posicoes.filter((p) => p.status === "a_aplicar" && p.saldoCentavos > 0);
  if (aAplicar <= 0 || !paradas.length) return null;
  const nome = paradas.length === 1 ? paradas[0].nome : "O dinheiro a aplicar";
  const pcts =
    meta > 0 ? (
      <>
        , a reserva vai de <strong>{pctSoAplicado}%</strong> para <strong>{pctMeta}%</strong> da meta
      </>
    ) : (
      ", ele passa a render"
    );
  return (
    <aside aria-label="Dica" className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0 rounded-[4px] bg-texto px-2 py-1 text-[11px] font-extrabold tracking-[0.12em] text-fundo">DICA</span>
      <p className="text-[16px] leading-[1.45] min-[760px]:text-[15px]">
        {nome}
        <span className="hidden min-[760px]:inline"> ({reaisTruncados(aAplicar)})</span> ainda está na conta corrente.{" "}
        <span className="min-[760px]:hidden">Aplicando{pcts}.</span>
        <span className="hidden min-[760px]:inline">Aplicando em algo com liquidez diária{pcts} hoje.</span>
      </p>
    </aside>
  );
}
