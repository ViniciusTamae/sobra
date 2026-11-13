"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";
import { nomeMes, reaisInteiros } from "@/lib/format";

type Sugestao = {
  categoriaId: number;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel";
  atualCentavos: number | null;
  sugeridoCentavos: number;
  motivo: string;
  motivoDaIA: boolean;
};
type Resultado = { meses: string[]; sugestoes: Sugestao[]; aviso?: string };

function Faisca() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z" />
    </svg>
  );
}

/**
 * "Sugerir orçamentos": o app calcula pelo que você já importou (fixa = maior mês; variável = média,
 * nunca abaixo dos gastos fixos marcados) e a IA explica o porquê. Nada muda até você aplicar.
 */
export function SugerirOrcamentos({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [erro, setErro] = useState<string | null>(null);

  async function pedir() {
    setAberto(true);
    setCarregando(true);
    setErro(null);
    setR(null);
    const res = await fetch("/api/orcamentos/sugestao", { method: "POST" }).catch(() => null);
    setCarregando(false);
    if (res?.status === 401) return router.push("/entrar?next=/ajustes");
    if (!res?.ok) return setErro("Não deu para calcular agora. Tente de novo.");
    const dados = (await res.json()) as Resultado;
    setR(dados);
    // Já vem marcado o que muda (sugestão diferente do orçamento atual).
    setMarcadas(new Set(dados.sugestoes.filter((s) => s.sugeridoCentavos !== s.atualCentavos).map((s) => s.categoriaId)));
  }

  async function aplicar() {
    if (!r) return;
    setAplicando(true);
    setErro(null);
    const escolhidas = r.sugestoes.filter((s) => marcadas.has(s.categoriaId));
    const respostas = await Promise.all(
      escolhidas.map((s) =>
        fetch(`/api/categorias/${s.categoriaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orcamentoCentavos: s.sugeridoCentavos }),
        }).catch(() => null),
      ),
    );
    setAplicando(false);
    if (respostas.some((x) => !x?.ok)) return setErro("Alguns orçamentos não foram salvos. Tente de novo.");
    setAberto(false);
    router.refresh();
  }

  function alternar(id: number) {
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const periodo =
    r && r.meses.length > 0
      ? r.meses.length === 1
        ? nomeMes(r.meses[0], true)
        : `${nomeMes(r.meses[r.meses.length - 1], true)} a ${nomeMes(r.meses[0], true)}`
      : "";
  const todosDaIA = r?.sugestoes.length && r.sugestoes.every((s) => s.motivoDaIA);

  return (
    <>
      <button
        type="button"
        onClick={() => void pedir()}
        className={`inline-flex min-h-11 items-center gap-2 rounded-campo border-[1.5px] border-texto px-4 text-[14px] font-bold hover:bg-campo ${className}`}
      >
        <Faisca />
        Sugerir orçamentos
      </button>

      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Sugerir orçamentos" tamanho="largo">
        {carregando && (
          <div aria-busy="true" aria-label="Calculando as sugestões" className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-campo bg-campo" />
            ))}
          </div>
        )}

        {!carregando && r && r.sugestoes.length === 0 && (
          <p className="text-[15px] text-apagado">
            Ainda não há gastos importados para basear as sugestões. Importe a fatura e o extrato de pelo menos um mês e tente de novo.
          </p>
        )}

        {!carregando && r && r.sugestoes.length > 0 && (
          <>
            <p className="text-[14px] text-apagado">
              Calculado com o que você importou ({periodo}): <strong className="text-texto">fixas</strong> usam o maior mês;{" "}
              <strong className="text-texto">variáveis</strong>, a média, sem ficar abaixo dos gastos marcados como fixos. Nada muda até você aplicar.
            </p>

            <ul className="mt-4 max-h-[52dvh] overflow-y-auto border-t border-linha">
              {r.sugestoes.map((s) => {
                const igual = s.sugeridoCentavos === s.atualCentavos;
                return (
                  <li key={s.categoriaId} className="border-b border-linha">
                    <label className="flex cursor-pointer items-start gap-3 py-3">
                      <input
                        type="checkbox"
                        checked={marcadas.has(s.categoriaId)}
                        onChange={() => alternar(s.categoriaId)}
                        aria-label={`Aplicar ${s.nome}: ${reaisInteiros(s.sugeridoCentavos)}`}
                        className="mt-1 size-5 shrink-0 accent-[var(--fg)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <span className="flex items-center gap-2 font-semibold">
                            <span className="size-2.5 rounded-[2px]" style={{ background: s.cor }} aria-hidden="true" />
                            {s.nome}
                            {s.tipo === "fixo" && <span className="rounded-full bg-texto px-2 text-[11px] font-bold text-fundo">fixo</span>}
                          </span>
                          <span className="valor text-[15px]">
                            <span className="text-apagado">{s.atualCentavos ? reaisInteiros(s.atualCentavos) : "sem orçamento"} → </span>
                            <strong className={igual ? "text-apagado" : ""}>{reaisInteiros(s.sugeridoCentavos)}</strong>
                          </span>
                        </span>
                        <span className="mt-1 block text-[13px] leading-snug text-apagado">{s.motivo}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>

            <p className="mt-3 text-[12px] text-apagado">
              {todosDaIA ? "Motivos escritos pela IA · os valores são calculados pelo app" : (r.aviso ?? "Motivos e valores calculados pelo app")}
            </p>
            {erro && (
              <p role="alert" className="mt-3 text-[14px] font-semibold text-estouro">
                {erro}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void aplicar()}
                disabled={aplicando || marcadas.size === 0}
                className="min-h-12 flex-1 rounded-campo bg-cta px-6 text-[16px] font-extrabold text-cta-texto disabled:opacity-50"
              >
                {aplicando ? "Aplicando…" : `Aplicar ${marcadas.size} ${marcadas.size === 1 ? "orçamento" : "orçamentos"}`}
              </button>
              <button type="button" onClick={() => setAberto(false)} className="min-h-12 px-4 font-semibold text-apagado">
                Agora não
              </button>
            </div>
          </>
        )}

        {!carregando && erro && !r && (
          <p role="alert" className="text-[14px] font-semibold text-estouro">
            {erro}
          </p>
        )}
      </Dialogo>
    </>
  );
}
