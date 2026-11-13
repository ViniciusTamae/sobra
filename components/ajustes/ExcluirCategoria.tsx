"use client";

import { useState } from "react";

type Opcao = { id: number; nome: string };

/**
 * Excluir categoria (dentro de "Editar"): pergunta para onde vão os lançamentos dela
 * antes de apagar. Sem destino, ficam sem categoria e aparecem em "Para revisar".
 */
export function ExcluirCategoria({
  categoria,
  quantidade,
  protegida,
  outras,
  aoExcluir,
}: {
  categoria: string;
  quantidade: number;
  protegida: boolean;
  outras: Opcao[];
  aoExcluir: (moverPara: number | null) => Promise<string | null>;
}) {
  const [confirmar, setConfirmar] = useState(false);
  const [destino, setDestino] = useState<string>("");
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (protegida) {
    return (
      <p className="border-t border-linha pt-4 text-[13px] text-apagado">
        {categoria} é usada pelo app para separar aplicações e resgates da reserva, por isso não pode ser excluída.
      </p>
    );
  }

  if (!confirmar) {
    return (
      <div className="border-t border-linha pt-4">
        <button type="button" onClick={() => setConfirmar(true)} className="min-h-12 w-full rounded-campo border-[1.5px] border-estouro font-bold text-estouro hover:bg-estouro/10">
          Excluir categoria
        </button>
      </div>
    );
  }

  async function excluir() {
    setExcluindo(true);
    setErro(null);
    const msg = await aoExcluir(destino === "" ? null : Number(destino));
    setExcluindo(false);
    if (msg) setErro(msg);
  }

  return (
    <div role="group" aria-label={`Excluir ${categoria}`} className="flex flex-col gap-3 rounded-campo border-[1.5px] border-estouro p-4">
      <p className="text-[15px] font-bold">Excluir {categoria}?</p>
      {quantidade > 0 ? (
        <>
          <p className="text-[14px] text-apagado">
            {quantidade === 1 ? "1 lançamento usa" : `${quantidade} lançamentos usam`} esta categoria. Para onde {quantidade === 1 ? "ele vai" : "eles vão"}?
          </p>
          <label htmlFor="excluir-destino" className="sr-only">
            Mover os lançamentos para
          </label>
          <select
            id="excluir-destino"
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            className="min-h-12 w-full rounded-campo border border-linha bg-campo px-3 font-semibold focus:border-texto focus:outline-none"
          >
            <option value="">Sem categoria (aparecem em Para revisar)</option>
            {outras.map((o) => (
              <option key={o.id} value={o.id}>
                Mover para {o.nome}
              </option>
            ))}
          </select>
          <p className="text-[12px] text-apagado">
            {destino === "" ? "As regras automáticas desta categoria serão apagadas." : "As regras automáticas desta categoria passam para a escolhida."}
          </p>
        </>
      ) : (
        <p className="text-[14px] text-apagado">Nenhum lançamento usa esta categoria.</p>
      )}
      {erro && (
        <p role="alert" className="text-[14px] font-semibold text-estouro">
          {erro}
        </p>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={() => void excluir()} disabled={excluindo} className="min-h-12 flex-1 rounded-campo bg-estouro font-bold text-white disabled:opacity-60">
          {excluindo ? "Excluindo…" : "Excluir de vez"}
        </button>
        <button type="button" onClick={() => setConfirmar(false)} className="min-h-12 px-4 font-semibold text-apagado">
          Manter
        </button>
      </div>
    </div>
  );
}
