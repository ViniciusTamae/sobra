"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { sugerirPadrao } from "@/lib/padrao";

export type OpcaoCategoria = { id: number; nome: string; cor: string };

/**
 * Escolher a categoria de um gasto, com "Usar sempre para …" (cria a regra e aplica nos gastos sem categoria).
 * Chips das categorias; "Usar sempre" vem ligado para gastos sem categoria, como no design.
 */
export function TrocarCategoria({
  transacaoId,
  descricao,
  categoriaAtual,
  categorias,
  aoTerminar,
}: {
  transacaoId: number;
  descricao: string;
  categoriaAtual: number | null;
  categorias: OpcaoCategoria[];
  aoTerminar: (mensagem: string) => void;
}) {
  const router = useRouter();
  const [escolhida, setEscolhida] = useState<number | null>(categoriaAtual);
  const [usarSempre, setUsarSempre] = useState(categoriaAtual === null);
  const [padrao, setPadrao] = useState(() => sugerirPadrao(descricao));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    if (escolhida === null) return setErro("Escolha uma categoria.");
    setSalvando(true);
    setErro(null);
    const res = await fetch(`/api/transacoes/${transacaoId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoriaId: escolhida, ...(usarSempre ? { criarRegra: { padrao } } : {}) }),
    });
    setSalvando(false);
    if (res.status === 401) return router.push("/entrar?next=/gastos");
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { erro?: string };
      return setErro(j.erro ? `Não deu para salvar: ${j.erro}.` : "Não deu para salvar. Tente de novo.");
    }
    const { aplicadaEm } = (await res.json()) as { aplicadaEm: number };
    const nome = categorias.find((c) => c.id === escolhida)?.nome ?? "";
    aoTerminar(
      usarSempre
        ? `Agora em ${nome}. Regra criada${aplicadaEm > 0 ? ` e aplicada em mais ${aplicadaEm} gasto${aplicadaEm > 1 ? "s" : ""}` : ""}.`
        : `Agora em ${nome}.`,
    );
    router.refresh();
  }

  return (
    <div>
      <fieldset>
        <legend className="mb-2 text-[14px] font-bold">Categoria</legend>
        <div className="flex flex-wrap gap-2">
          {categorias.map((c) => {
            const ativo = escolhida === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={ativo}
                onClick={() => setEscolhida(c.id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold ${
                  ativo ? "border-texto bg-texto text-fundo" : "border-linha"
                }`}
              >
                <span className="size-2.5 rounded-[2px]" style={{ background: c.cor }} aria-hidden="true" />
                {c.nome}
                {ativo && <span aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label className="mt-4 flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" checked={usarSempre} onChange={(e) => setUsarSempre(e.target.checked)} className="size-5 accent-[var(--fg)]" />
        Usar sempre para gastos que contêm
      </label>
      {usarSempre && (
        <input
          aria-label="Trecho da descrição para a regra"
          value={padrao}
          onChange={(e) => setPadrao(e.target.value)}
          maxLength={80}
          className="valor min-h-11 w-full rounded-campo border border-linha bg-campo px-4 text-[15px] font-semibold uppercase focus:border-texto focus:outline-none"
        />
      )}

      {erro && <p role="alert" className="mt-3 text-[14px] font-semibold text-estouro">{erro}</p>}
      <button
        type="button"
        onClick={() => void salvar()}
        disabled={salvando || escolhida === null}
        className="mt-4 min-h-12 w-full rounded-campo bg-texto font-bold text-fundo disabled:opacity-50"
      >
        {salvando ? "Salvando…" : "Salvar categoria"}
      </button>
    </div>
  );
}
