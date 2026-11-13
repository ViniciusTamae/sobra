import type { PontoHistorico } from "@/lib/resumo";
import { nomeMes } from "@/lib/format";
import { cascata } from "@/components/cascata";

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const ALTURA = 150; // px da área das barras

/**
 * "Quanto sobrou por mês": últimos 6 meses, mês atual em destaque e anteriores apagados.
 * Barras em HTML/CSS (sem biblioteca de gráficos). Mês negativo desce abaixo da linha, em vermelho.
 */
export function SobraPorMes({ pontos, mesAtual }: { pontos: PontoHistorico[]; mesAtual: string }) {
  const comDados = pontos.filter((p) => p.temDados);
  const maxPos = Math.max(0, ...comDados.map((p) => p.sobrouCentavos));
  const maxNeg = Math.max(0, ...comDados.map((p) => -p.sobrouCentavos));
  const escala = maxPos + maxNeg || 1;
  const alturaPos = Math.round((maxPos / escala) * ALTURA);
  const alturaNeg = ALTURA - alturaPos;

  const descricao = comDados.map((p) => `${nomeMes(p.mes, true)}: ${p.sobrouCentavos < 0 ? "faltou" : "sobrou"} R$ ${inteiro.format(Math.abs(Math.round(p.sobrouCentavos / 100)))}`).join("; ");

  return (
    <section aria-labelledby="sobra-por-mes">
      <h2 id="sobra-por-mes" className="text-[17px] font-bold">Quanto sobrou por mês</h2>
      <p className="sr-only">{descricao || "Ainda não há meses com dados."}</p>
      <ol className="mt-6 grid grid-cols-6 gap-3" aria-hidden="true">
        {pontos.map((p, i) => {
          const atual = p.mes === mesAtual;
          const v = p.sobrouCentavos;
          const h = Math.max(2, Math.round((Math.abs(v) / escala) * ALTURA));
          const cor = v < 0 ? "bg-estouro" : atual ? "bg-texto" : "bg-vazio";
          return (
            <li key={p.mes} className="flex flex-col items-center">
              {/* parte positiva */}
              <div className="flex w-full flex-col items-center justify-end" style={{ height: alturaPos + 22 }}>
                {p.temDados && v >= 0 && (
                  <>
                    <span className={`valor mb-1 text-[12px] font-bold ${atual ? "" : "text-apagado"}`}>{inteiro.format(Math.round(v / 100))}</span>
                    <span className={`cascata-y w-full max-w-[60px] rounded-t-[4px] ${cor}`} style={{ height: h, ...cascata(i, pontos.length, 250) }} />
                  </>
                )}
              </div>
              {/* parte negativa */}
              {alturaNeg > 0 && (
                <div className="flex w-full flex-col items-center border-t border-linha" style={{ height: alturaNeg + 22 }}>
                  {p.temDados && v < 0 && (
                    <>
                      <span className={`cascata-y-baixo w-full max-w-[60px] rounded-b-[4px] ${cor} ${atual ? "" : "opacity-60"}`} style={{ height: h, ...cascata(i, pontos.length, 250) }} />
                      <span className="valor mt-1 text-[12px] font-bold text-estouro">−{inteiro.format(Math.round(-v / 100))}</span>
                    </>
                  )}
                </div>
              )}
              <span className={`mt-2 text-[12px] ${atual ? "font-bold" : "text-apagado"}`}>{nomeMes(p.mes, true).slice(0, 3)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
