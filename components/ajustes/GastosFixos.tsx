"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type FixoLinha = { id: number; padrao: string };

/** Gastos marcados como fixos ("Gasto fixo" nos detalhes do gasto), com a opção de tirar. */
export function GastosFixos({ fixos }: { fixos: FixoLinha[] }) {
  const router = useRouter();
  const [tirados, setTirados] = useState<Set<number>>(new Set());
  const visiveis = fixos.filter((f) => !tirados.has(f.id));

  async function tirar(id: number) {
    setTirados((s) => new Set(s).add(id));
    await fetch(`/api/fixos/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <section aria-labelledby="gastos-fixos" className="mt-8">
      <h2 id="gastos-fixos" className="border-b-[1.5px] border-texto pb-2 text-[12px] font-extrabold tracking-[0.08em]">
        GASTOS FIXOS · {visiveis.length}
      </h2>
      {visiveis.length === 0 ? (
        <p className="py-3 text-[14px] text-apagado">
          Nenhum ainda. Abra um gasto de todo mês (ex.: conta de celular) e ligue &ldquo;Gasto fixo&rdquo;. Categorias fixas já contam sozinhas.
        </p>
      ) : (
        <ul>
          {visiveis.map((f) => (
            <li key={f.id} className="flex items-center gap-3 border-b border-linha py-1 text-[14px]">
              <span className="min-w-0 flex-1 truncate font-semibold">contém &ldquo;{f.padrao}&rdquo;</span>
              <button type="button" onClick={() => void tirar(f.id)} aria-label={`Deixar de ser fixo: ${f.padrao}`} className="grid size-11 shrink-0 place-items-center text-[18px] text-apagado hover:text-estouro">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
