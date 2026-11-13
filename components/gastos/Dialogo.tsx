"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** <dialog> nativo: foco preso, Esc fecha, fundo escurecido. Folha de baixo no celular, caixa central no computador. */
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  tamanho = "padrao",
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  /** "largo": até 880 px no computador (detalhes do gasto em duas colunas). */
  tamanho?: "padrao" | "largo";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      onClose={aoFechar}
      onClick={(e) => e.target === ref.current && aoFechar()}
      aria-label={titulo}
      className={`m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[16px] bg-fundo p-0 text-texto backdrop:bg-black/50 min-[760px]:m-auto min-[760px]:max-h-[88dvh] min-[760px]:rounded-painel ${
        tamanho === "largo" ? "min-[760px]:w-[min(880px,calc(100vw-4rem))] min-[760px]:max-w-[880px]" : "min-[760px]:max-w-[440px]"
      }`}
    >
      <div className={`px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] min-[760px]:p-6 ${tamanho === "largo" ? "min-[760px]:p-8" : ""}`}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-[20px] font-bold">{titulo}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="-mt-2 -mr-2 grid size-11 place-items-center text-[22px] text-apagado">
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
