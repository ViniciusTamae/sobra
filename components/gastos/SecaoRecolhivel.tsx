"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { reais } from "@/lib/format";

const chave = (id: string) => `sobra-secao-fechada:${id}`;

/**
 * Bloco da lista de gastos (Cartão ou Conta) que abre e fecha tocando no cabeçalho.
 * Fechado, continua mostrando título, período e total. O estado fica guardado neste aparelho.
 */
export function SecaoRecolhivel({
  id,
  titulo,
  detalhe,
  total,
  children,
}: {
  id: string;
  titulo: string;
  detalhe: string;
  total: number;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(true);
  const idTitulo = useId();
  const idCorpo = useId();

  useEffect(() => {
    try {
      // Preferência deste aparelho (lida depois de montar: no servidor não há localStorage)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(chave(id)) === "1") setAberto(false);
    } catch {
      // modo privado: começa aberto
    }
  }, [id]);

  function alternar() {
    const novo = !aberto;
    setAberto(novo);
    try {
      if (novo) localStorage.removeItem(chave(id));
      else localStorage.setItem(chave(id), "1");
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  }

  return (
    <section aria-labelledby={idTitulo} className="mt-8 first:mt-2">
      <h2>
        <button
          type="button"
          onClick={alternar}
          aria-expanded={aberto}
          aria-controls={idCorpo}
          className="flex w-full items-center gap-3 rounded-painel bg-campo px-4 py-3 text-left hover:brightness-[0.97] dark:hover:brightness-110"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
            className={`shrink-0 transition-transform ${aberto ? "rotate-90" : ""}`}
          >
            <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="min-w-0 flex-1">
            <span id={idTitulo} className="block text-[17px] font-bold">
              {titulo}
            </span>
            <span className="block text-[13px] font-normal text-apagado">{detalhe}</span>
          </span>
          <span className="valor shrink-0 text-[17px] font-bold">{reais(total)}</span>
          <span className="sr-only">{aberto ? "(recolher)" : "(mostrar)"}</span>
        </button>
      </h2>
      <div id={idCorpo} hidden={!aberto}>
        {children}
      </div>
    </section>
  );
}
