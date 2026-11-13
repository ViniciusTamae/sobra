"use client";

import { useCallback, useEffect, useState } from "react";

type Dica = { dicas: string[]; origem: "ia" | "app"; aviso?: string };

/** Valores "R$ 1.234,56" em negrito, como no design. */
function ComValores({ texto }: { texto: string }) {
  const partes = texto.split(/(R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?)/g);
  return (
    <>
      {partes.map((p, i) => (/^R\$/.test(p) ? <strong key={i} className="valor">{p}</strong> : <span key={i}>{p}</span>))}
    </>
  );
}

/**
 * Dica do mês (Tarefa 2). Pede ao servidor, que reaproveita a dica guardada quando os dados
 * não mudaram. Os números da dica foram conferidos contra o resumo: nenhum é inventado.
 */
export function DicaDoMes({ mes }: { mes: string }) {
  const [dica, setDica] = useState<Dica | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);

  const buscar = useCallback(
    async (forcar: boolean): Promise<Dica> => {
      const res = await fetch(`/api/analise?mes=${mes}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forcar }),
      });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as Dica;
    },
    [mes],
  );

  // Primeira carga: o estado só muda quando a resposta chega.
  useEffect(() => {
    let vivo = true;
    buscar(false)
      .then((d) => vivo && setDica(d))
      .catch(() => vivo && setErro(true))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [buscar]);

  async function pedir(forcar: boolean) {
    setCarregando(true);
    setErro(false);
    try {
      setDica(await buscar(forcar));
    } catch {
      setErro(true);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <section aria-labelledby="dica-titulo" aria-busy={carregando} className="mt-8 border-t border-linha pt-6">
      <h2 id="dica-titulo" className="inline-block rounded-[4px] bg-texto px-2 py-0.5 text-[12px] font-extrabold tracking-[0.1em] text-fundo">
        DICA
      </h2>

      {carregando && !dica && (
        <div className="mt-3 space-y-2" aria-label="Escrevendo a dica do mês">
          <div className="h-4 w-11/12 animate-pulse rounded bg-campo" />
          <div className="h-4 w-9/12 animate-pulse rounded bg-campo" />
        </div>
      )}

      {erro && !carregando && <p className="mt-3 text-[15px] text-apagado">Não deu para preparar a dica agora.</p>}

      {dica && dica.dicas.length > 0 && (
        <div className={`mt-3 space-y-3 text-[16px] leading-relaxed ${carregando ? "opacity-50" : ""}`}>
          {dica.dicas.map((d, i) => (
            <p key={i}>
              <ComValores texto={d} />
            </p>
          ))}
        </div>
      )}

      {dica && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-apagado">
          <span>{dica.origem === "ia" ? "Escrita pela IA · os números vêm do seu resumo" : (dica.aviso ?? "Dica do app")}</span>
          <button type="button" onClick={() => void pedir(true)} disabled={carregando} className="min-h-9 font-semibold underline underline-offset-2 disabled:opacity-50">
            {carregando ? "Refazendo…" : "Refazer dica"}
          </button>
        </div>
      )}
    </section>
  );
}
