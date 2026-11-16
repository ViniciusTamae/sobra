"use client";

import { abrirLeticia } from "@/components/LeticiaIA";

/** Reserva: "Como guardar mais" agora é uma pergunta da LeticiaIA (abre a conversa já nela). */
export function PerguntarLeticia() {
  return (
    <section aria-labelledby="como-guardar" className="rounded-painel border border-linha p-5">
      <h2 id="como-guardar" className="text-[17px] font-bold">
        Como guardar mais
      </h2>
      <p className="mt-1 text-[14px] text-apagado">A LeticiaIA olha seus gastos dos últimos meses e diz onde cortar para a meta chegar antes. Os valores são calculados pelo app.</p>
      <button
        type="button"
        onClick={() => abrirLeticia("guardar")}
        className="mt-4 inline-flex min-h-11 items-center rounded-campo bg-texto px-5 text-[15px] font-bold text-fundo"
      >
        Perguntar à LeticiaIA
      </button>
    </section>
  );
}
