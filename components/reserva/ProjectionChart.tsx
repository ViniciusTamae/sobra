"use client";

import { cascata } from "@/components/cascata";
import { amostrarSerie, mesAno, mesCurto, milCurto, reaisTruncados } from "@/lib/reserva";
import { metaAtingida, plMeses, useSimulador } from "./ProjectionPanel";

const ALTURA = 180; // px da base até a linha da meta

/**
 * "Projeção até a meta" (computador): uma barra por mês, do mês de hoje até o mês em que a meta fecha.
 * Hoje sólido, futuros neutros, último com contorno; linha tracejada na altura da meta. Sem biblioteca.
 */
export function ProjectionChart() {
  const { dados, aporte, projecao } = useSimulador();
  if (!projecao || !projecao.serie.length || metaAtingida(dados) || aporte === null) return null;

  const meta = dados.metaCentavos;
  const pontos = amostrarSerie(projecao.serie);
  const ultimo = pontos.length - 1;
  const altura = (c: number) => Math.max(4, Math.round((c / meta) * ALTURA));
  const subtitulo = dados.nomeAAplicar
    ? `aplicando ${dados.nomeAAplicar[0].toLowerCase()}${dados.nomeAAplicar.slice(1)} + ${reaisTruncados(aporte)}/mês`
    : `guardando ${reaisTruncados(aporte)}/mês`;
  const frase = `Projeção: guardando ${reaisTruncados(aporte)} por mês, a reserva chega na meta de ${reaisTruncados(meta)} em ${projecao.mesAno} (${plMeses(projecao.meses)}).`;
  // Rótulo do 1º mês: em cima da barra; se encostaria na linha da meta, vai para dentro da barra.
  const primeiroDentro = altura(pontos[0].centavos) > ALTURA - 24;

  return (
    <section aria-labelledby="grafico-titulo" className="mt-8 hidden border-t border-linha pt-8 min-[760px]:block">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="grafico-titulo" className="text-[17px] font-bold">Projeção até a meta</h2>
        <p className="text-[13px] text-apagado">{subtitulo}</p>
      </div>

      <div role="img" aria-label={frase} className="relative mt-6" style={{ height: ALTURA + 52 }}>
        {/* Linha da meta, com o rótulo à esquerda (acima da linha) */}
        <div aria-hidden="true" className="absolute inset-x-0 border-t-2 border-dashed border-tracejado" style={{ top: 24 }} />
        <span aria-hidden="true" className="absolute left-0 top-0 text-[12px] font-bold">
          meta {reaisTruncados(meta)}
        </span>

        <ol aria-hidden="true" className="absolute inset-x-0 flex items-end gap-[2.5%] px-[1.5%]" style={{ top: 24, height: ALTURA }}>
          {pontos.map((p, i) => {
            const h = altura(p.centavos);
            const cor = i === 0 ? "bg-reserva" : i === ultimo ? "bg-futuro border-2 border-reserva" : "bg-futuro";
            return (
              <li key={p.mes} className="relative flex h-full min-w-0 flex-1 flex-col justify-end">
                {i === 0 && (
                  <span
                    className={`absolute left-1/2 -translate-x-1/2 text-[12px] font-bold whitespace-nowrap ${primeiroDentro ? "text-fundo" : ""}`}
                    style={{ bottom: primeiroDentro ? h - 20 : h + 6 }}
                  >
                    {milCurto(p.centavos)}
                  </span>
                )}
                {i === ultimo && (
                  <span className="absolute right-0 text-[12px] font-bold whitespace-nowrap" style={{ top: -24 }}>
                    {milCurto(p.centavos)}
                  </span>
                )}
                <span className={`cascata-y block w-full rounded-t-[3px] transition-[height] duration-500 ease-[cubic-bezier(.2,.7,.2,1)] ${cor}`} style={{ height: h, ...cascata(i, pontos.length, 200) }} />
                <span className="absolute inset-x-0 text-center text-[12px] whitespace-nowrap text-apagado" style={{ top: ALTURA + 8 }}>
                  {mesCurto(p.mes)}
                  {p.mes.endsWith("-01") && i !== 0 && <span className="block text-[10px]">{p.mes.slice(0, 4)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* sr-only numa div: em <table> o navegador ignora a altura de 1 px e a tabela esticava a página */}
      <div className="sr-only">
      <table>
        <caption>Projeção mês a mês</caption>
        <thead>
          <tr>
            <th scope="col">Mês</th>
            <th scope="col">Reserva</th>
          </tr>
        </thead>
        <tbody>
          {projecao.serie.map((p) => (
            <tr key={p.mes}>
              <td>{mesAno(p.mes)}</td>
              <td>{reaisTruncados(p.centavos)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}
