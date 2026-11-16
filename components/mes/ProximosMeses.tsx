import { cascata } from "@/components/cascata";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import type { Planejamento } from "@/lib/planejamento-tela";
import { dataCurta, reais, reaisInteiros } from "@/lib/format";
import { mesAno } from "@/lib/reserva";

/**
 * "Próximos meses" (aba Mês, só no mês de hoje): saldo projetado até o fim do mês, parcelas que já
 * comprometem as próximas faturas e cobranças que se repetem. Números do código (lib/planejamento.ts).
 */
export function ProximosMeses({ p, hoje }: { p: Planejamento; hoje: string }) {
  const temParcelas = p.comprometido.some((m) => m.centavos > 0);
  if (!p.saldo && !temParcelas && p.recorrentes.length === 0) return null;
  const maior = Math.max(1, ...p.comprometido.map((m) => m.centavos));
  const fimDoMes = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0)).getUTCDate();

  return (
    <section aria-labelledby="proximos" className="mt-10 border-t border-linha pt-8">
      <h2 id="proximos" className="text-[17px] font-bold">
        Próximos meses
      </h2>
      <div className="mt-4 grid gap-x-12 gap-y-10 min-[760px]:grid-cols-3">
        {p.saldo && (
          <section aria-labelledby="saldo-projetado" className="min-w-0">
            <h3 id="saldo-projetado" className="text-[14px] text-apagado">
              Deve sobrar nas contas no dia {fimDoMes}
            </h3>
            <p className={`num-grande mt-1 text-[40px] leading-none ${p.saldo.projetadoCentavos < 0 ? "text-estouro" : ""}`} data-testid="saldo-projetado">
              {p.saldo.projetadoCentavos < 0 && "−"}
              <NumeroAnimado valor={Math.abs(p.saldo.projetadoCentavos)} formato="reaisInteiros" />
            </p>
            <dl className="mt-3 text-[14px]">
              <div className="flex justify-between gap-3 border-b border-linha py-2">
                <dt className="text-apagado">Nas contas hoje</dt>
                <dd className="valor font-bold">{reais(p.saldo.saldoHojeCentavos)}</dd>
              </div>
              {p.saldo.faturaCentavos > 0 && (
                <div className="flex justify-between gap-3 border-b border-linha py-2">
                  <dt className="text-apagado">Fatura do cartão ({dataCurta(p.saldo.faturaVencimento!)})</dt>
                  <dd className="valor font-bold">− {reais(p.saldo.faturaCentavos)}</dd>
                </div>
              )}
              {p.saldo.aindaVaoCair.map((r) => (
                <div key={r.exemplo} className="flex justify-between gap-3 border-b border-linha py-2">
                  <dt className="min-w-0 truncate text-apagado">
                    {r.exemplo} (dia {r.dia})
                  </dt>
                  <dd className="valor shrink-0 font-bold">− {reais(r.centavos)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[12px] text-apagado">Estimativa conservadora: não conta salário nem outras entradas que ainda vão cair.</p>
          </section>
        )}

        {temParcelas && (
          <section aria-labelledby="parcelas" className="min-w-0">
            <h3 id="parcelas" className="text-[14px] text-apagado">
              Já comprometido com parcelas
            </h3>
            <ul className="mt-3">
              {p.comprometido.map((m, i) => (
                <li key={m.mes} className="grid grid-cols-[64px_1fr_auto] items-center gap-3 py-1.5 text-[14px]">
                  <span className="text-apagado">{mesAno(m.mes)}</span>
                  <span className="h-[10px] overflow-hidden rounded-[3px] bg-vazio" aria-hidden="true">
                    {m.centavos > 0 && <span className="cascata-x block h-full bg-texto" style={{ width: `${(m.centavos / maior) * 100}%`, ...cascata(i, p.comprometido.length) }} />}
                  </span>
                  <span className="valor font-bold">{m.centavos > 0 ? reaisInteiros(m.centavos) : "—"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-apagado">
              {p.parcelasDoBanco ? "Parcelas que o banco já informou." : "Projetado pelas parcelas das faturas importadas."}
            </p>
          </section>
        )}

        {p.recorrentes.length > 0 && (
          <section aria-labelledby="recorrentes" className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="recorrentes" className="text-[14px] text-apagado">
                Cobranças todo mês
              </h3>
              <span className="valor text-[15px] font-bold" data-testid="recorrentes-total">
                {reaisInteiros(p.totalRecorrentesCentavos)}/mês
              </span>
            </div>
            <ul className="mt-2">
              {p.recorrentes.map((r) => (
                <li key={`${r.contaTipo}-${r.padrao}`} className="flex items-baseline justify-between gap-3 border-b border-linha py-2 text-[14px]">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold uppercase">{r.exemplo}</span>
                    <span className="block text-[12px] text-apagado">
                      {r.contaTipo === "cartao" ? "cartão" : "conta"} · por volta do dia {r.dia}
                      {r.jaCaiu ? " · já veio este mês" : ""}
                    </span>
                  </span>
                  <span className="valor shrink-0 font-bold">{reais(r.centavos)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-apagado">Apareceram em pelo menos 3 dos últimos 4 meses, com valor parecido.</p>
          </section>
        )}
      </div>
    </section>
  );
}
