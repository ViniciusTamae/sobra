"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { nomeMes } from "@/lib/format";
import { lerValor } from "./AddContributionSheet";
import { useContagem } from "@/components/NumeroAnimado";
import { MESES_MAXIMOS_PROJECAO, mesAno, mesMais, projetar, reaisTruncados, umaCasaDecimal, type Projecao, type ResumoReserva } from "@/lib/reserva";

/** O que o painel e o gráfico precisam (sem a lista de aplicações). */
export type DadosProjecao = Pick<
  ResumoReserva,
  "guardadoCentavos" | "metaCentavos" | "ritmoMensalCentavos" | "mesHoje" | "simulacoes" | "mesesCobertos" | "mesesProvisorios" | "projecao"
> & { nomeAAplicar: string | null };

type Estado = {
  dados: DadosProjecao;
  aporte: number | null;
  /** Chip: escolhe um valor pronto e limpa o que foi digitado. */
  escolher: (a: number) => void;
  /** Valor digitado ("1.500" ou "1.500,00"); vazio volta para o ritmo atual. */
  digitado: string;
  digitar: (texto: string) => void;
  /** O texto digitado não é um valor válido. */
  invalido: boolean;
  projecao: Projecao | null;
};
const Ctx = createContext<Estado | null>(null);

/** Estado do chip do simulador, dividido entre o painel (coluna direita) e o gráfico (linha de baixo). */
export function SimuladorProvider({ dados, children }: { dados: DadosProjecao; children: ReactNode }) {
  const padrao = dados.ritmoMensalCentavos > 0 ? dados.ritmoMensalCentavos : null;
  const [escolhido, setEscolhido] = useState<number | null>(padrao);
  const [digitado, setDigitado] = useState("");
  const lido = digitado.trim() ? lerValor(digitado) : null;
  const invalido = digitado.trim() !== "" && lido === null;
  const aporte = digitado.trim() ? lido : escolhido;
  // Mesmas funções puras do servidor (lib/reserva.ts): nenhum número novo vem de fora.
  const projecao = aporte === null ? null : projetar(dados.guardadoCentavos, dados.metaCentavos, aporte, dados.mesHoje);
  const escolher = (a: number) => {
    setEscolhido(a);
    setDigitado("");
  };
  return <Ctx.Provider value={{ dados, aporte, escolher, digitado, digitar: setDigitado, invalido, projecao }}>{children}</Ctx.Provider>;
}

/** "Quanto você vai guardar por mês?": escreva o valor e a data da meta muda na hora. */
export function CampoAporte({ id }: { id: string }) {
  const { digitado, digitar, invalido } = useSimulador();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-bold">
        Quanto você vai guardar por mês?
      </label>
      <div className={`flex min-h-12 items-center rounded-campo border bg-fundo px-3 focus-within:border-texto ${invalido ? "border-estouro" : "border-linha"}`}>
        <span aria-hidden="true" className="text-[15px] text-apagado">R$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={digitado}
          onChange={(e) => digitar(e.target.value)}
          placeholder="Ex.: 1.500"
          aria-invalid={invalido}
          aria-describedby={invalido ? `${id}-erro` : undefined}
          className="valor min-w-0 flex-1 bg-transparent px-2 py-2 text-[17px] font-bold outline-none placeholder:font-normal placeholder:text-apagado"
        />
        {digitado && (
          <button type="button" onClick={() => digitar("")} aria-label="Limpar valor" className="grid size-9 place-items-center rounded-campo text-[18px] text-apagado hover:bg-campo hover:text-texto">
            ×
          </button>
        )}
      </div>
      {invalido && (
        <p id={`${id}-erro`} className="mt-1 text-[13px] font-semibold text-estouro">
          Escreva um valor maior que zero. Ex.: 1.500
        </p>
      )}
    </div>
  );
}

export function useSimulador(): Estado {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSimulador fora do SimuladorProvider");
  return v;
}

export const metaAtingida = (d: Pick<DadosProjecao, "guardadoCentavos" | "metaCentavos">) => d.metaCentavos > 0 && d.guardadoCentavos >= d.metaCentavos;

/** "jul/2027" rolando mês a mês desde hoje (e da data antiga até a nova quando o valor simulado muda). */
function MesAnoRolando({ mesHoje, meses }: { mesHoje: string; meses: number }) {
  const longo = meses > MESES_MAXIMOS_PROJECAO;
  const k = useContagem(longo ? 0 : meses, { duracao: Math.min(1100, 300 + meses * 60) });
  if (longo) return <>mais de 10 anos</>;
  return <span data-valor-final={mesAno(mesMais(mesHoje, meses))}>{mesAno(mesMais(mesHoje, Math.round(k)))}</span>;
}

export const plMeses = (n: number) => `${n} ${n === 1 ? "mês" : "meses"}`;

function AvisoProvisorio({ meses }: { meses: string[] }) {
  if (!meses.length) return null;
  const nomes = meses.map((m) => nomeMes(m, true));
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0];
  return <p className="mt-2 text-[13px] text-apagado">Ritmo calculado com {lista} provisório{nomes.length > 1 ? "s" : ""}.</p>;
}

/** Computador: painel areia "A meta fecha em" + simulador "E se eu guardar por mês…". */
export function ProjectionPanel() {
  const { dados, aporte, escolher, digitado, projecao } = useSimulador();

  if (dados.metaCentavos <= 0) {
    return (
      <section className="hidden rounded-painel bg-campo p-5 min-[760px]:block">
        <p className="text-[15px]">Sem gastos fixos ainda para calcular a meta.</p>
        <p className="mt-1 text-[13px] text-apagado">Importe seus extratos ou marque categorias como fixo em Ajustes.</p>
      </section>
    );
  }
  if (metaAtingida(dados)) {
    return (
      <section className="hidden rounded-painel bg-campo p-5 min-[760px]:block">
        <p className="text-[17px] font-bold">Meta atingida. A reserva cobre {umaCasaDecimal(dados.mesesCobertos)} meses.</p>
      </section>
    );
  }

  const noRitmo = aporte !== null && aporte === dados.ritmoMensalCentavos && !digitado.trim();
  return (
    <section aria-labelledby="meta-fecha" className="hidden rounded-painel bg-campo p-5 min-[760px]:block">
      {projecao ? (
        <>
          <h2 id="meta-fecha" className="text-[13px] text-apagado">A meta fecha em</h2>
          <p className="num-grande mt-1 text-[64px] leading-none" aria-live="polite">
            <MesAnoRolando mesHoje={dados.mesHoje} meses={projecao.meses} />
          </p>
          <p className="mt-2 text-[13px] text-apagado">
            {noRitmo ? (
              <>no ritmo atual de {reaisTruncados(aporte)}/mês (média da sobra dos últimos 3 meses)</>
            ) : (
              <>guardando {reaisTruncados(aporte!)}/mês ({plMeses(projecao.meses)})</>
            )}
          </p>
        </>
      ) : (
        <>
          <h2 id="meta-fecha" className="text-[20px] font-bold">{digitado.trim() ? "A meta fecha em" : "No ritmo atual a meta não fecha."}</h2>
          <p className="mt-1 text-[14px] text-apagado">{digitado.trim() ? "Escreva quanto vai guardar por mês." : "Use o simulador para ver quanto guardar por mês."}</p>
        </>
      )}
      <AvisoProvisorio meses={dados.mesesProvisorios} />

      {dados.simulacoes.length > 0 && (
        <div className="mt-4 border-t border-linha pt-4">
          <p className="text-[14px] font-bold">E se eu guardar por mês…</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {dados.simulacoes.map((s) => {
              const ativo = !digitado.trim() && s.aporteCentavos === aporte;
              return (
                <button
                  key={s.aporteCentavos}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => escolher(s.aporteCentavos)}
                  className={`min-h-11 rounded-full border px-4 text-[13px] font-bold ${ativo ? "border-texto bg-texto text-fundo" : "border-linha bg-fundo hover:border-texto"}`}
                >
                  {reaisTruncados(s.aporteCentavos)} → {s.meses > MESES_MAXIMOS_PROJECAO ? "+10 anos" : s.mesAno}
                </button>
              );
            })}
          </div>
          <div className="mt-4">
            <CampoAporte id="aporte-simulado" />
          </div>
        </div>
      )}
    </section>
  );
}

/** Celular: a frase numa caixa areia (sem chips) e o campo para escrever quanto guardar por mês. */
export function ProjecaoCelular() {
  const { dados, aporte, digitado, projecao } = useSimulador();
  const usandoDigitado = digitado.trim() !== "" && aporte !== null;
  const p = usandoDigitado ? projecao : dados.projecao;
  const valorMes = usandoDigitado ? aporte : dados.ritmoMensalCentavos;
  const fim = (x: NonNullable<typeof p>) => (x.meses > MESES_MAXIMOS_PROJECAO ? "mais de 10 anos" : x.mesAno);
  let frase: ReactNode;
  if (dados.metaCentavos <= 0) frase = "Sem gastos fixos ainda para calcular a meta.";
  else if (metaAtingida(dados)) frase = `Meta atingida. A reserva cobre ${umaCasaDecimal(dados.mesesCobertos)} meses.`;
  else if (!p) frase = "No ritmo atual a meta não fecha. Escreva abaixo quanto vai guardar por mês.";
  else
    frase = (
      <>
        {usandoDigitado ? "Guardando " : "No ritmo de "}
        <strong>{reaisTruncados(valorMes)}/mês</strong>, a meta fecha em <strong>{fim(p)}</strong> (~{plMeses(p.meses)}).
      </>
    );
  const podeSimular = dados.metaCentavos > 0 && !metaAtingida(dados);
  return (
    <section className="rounded-[10px] bg-campo px-5 py-4 text-[16px] min-[760px]:hidden">
      <p aria-live="polite">{frase}</p>
      {!usandoDigitado && <AvisoProvisorio meses={dados.mesesProvisorios} />}
      {podeSimular && (
        <div className="mt-4">
          <CampoAporte id="aporte-simulado-celular" />
        </div>
      )}
    </section>
  );
}
