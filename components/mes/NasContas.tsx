import Link from "next/link";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import type { LinhaConta } from "@/lib/contas";
import { reais, reaisInteiros } from "@/lib/format";
import { quando } from "@/lib/sync-texto";

/**
 * "Nas suas contas": quanto tem agora em cada conta corrente (o número que o banco informa, pela sincronização)
 * e quanto saiu dela no mês em débito, Pix e boleto. Em meses passados só o gasto (o saldo do banco é o de hoje).
 */
export function NasContas({
  linhas,
  totalCentavos,
  mostrarSaldo,
  mes,
  hoje,
}: {
  linhas: LinhaConta[];
  totalCentavos: number | null;
  mostrarSaldo: boolean;
  mes: string;
  hoje: string;
}) {
  if (linhas.length === 0) return null;
  const comSaldo = mostrarSaldo && totalCentavos !== null;
  const lido = linhas.map((l) => l.saldoEm).filter((x): x is string => Boolean(x)).sort()[0];
  return (
    <section aria-labelledby="nas-contas" className="mt-8 border-t border-linha pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="nas-contas" className="text-[17px] font-bold">
          Nas suas contas
        </h2>
        {comSaldo && (
          <span className={`valor text-[17px] font-bold ${totalCentavos! < 0 ? "text-estouro" : ""}`} data-testid="contas-total">
            <NumeroAnimado valor={totalCentavos!} formato="reaisInteiros" />
          </span>
        )}
      </div>
      <ul className="mt-2">
        {linhas.map((l) => (
          <li key={l.banco} className="border-b border-linha py-3">
            <Link href={`/gastos?mes=${mes}&ver=extrato&banco=${encodeURIComponent(l.banco)}`} className="group flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold group-hover:underline group-hover:underline-offset-4">{l.banco}</span>
                <span className="block text-[13px] text-apagado">
                  {l.gastouNoMesCentavos > 0 ? `saiu ${reaisInteiros(l.gastouNoMesCentavos)} no débito/Pix neste mês` : "nada saiu no débito/Pix neste mês"}
                </span>
              </span>
              {mostrarSaldo && (
                <span className={`valor shrink-0 text-[15px] font-bold ${l.saldoCentavos !== null && l.saldoCentavos < 0 ? "text-estouro" : ""}`}>
                  {l.saldoCentavos === null ? "—" : reais(l.saldoCentavos)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {comSaldo && lido && <p className="mt-2 text-[13px] text-apagado">Saldo informado pelos bancos · atualizado {quando(lido, hoje)}</p>}
      {!mostrarSaldo && <p className="mt-2 text-[13px] text-apagado">O saldo aparece no mês de hoje.</p>}
    </section>
  );
}
