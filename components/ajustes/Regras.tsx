"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";

export type RegraLinha = { id: number; padrao: string; categoriaNome: string; categoriaCor: string };

function Linha({ r, aoApagar }: { r: RegraLinha; aoApagar?: () => void }) {
  return (
    <li className="flex items-center gap-3 border-b border-linha py-2.5 text-[14px]">
      <span className="min-w-0 flex-1 truncate font-semibold">contém &ldquo;{r.padrao}&rdquo;</span>
      <span className="text-apagado" aria-hidden="true">→</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span className="size-2.5 rounded-[2px]" style={{ background: r.categoriaCor }} aria-hidden="true" />
        {r.categoriaNome}
      </span>
      {aoApagar && (
        <button type="button" onClick={aoApagar} aria-label={`Apagar regra ${r.padrao}`} className="grid size-11 shrink-0 place-items-center text-[18px] text-apagado hover:text-estouro">
          ×
        </button>
      )}
    </li>
  );
}

/** Regras automáticas: contagem, as últimas e a lista completa (com apagar). */
export function Regras({ regras }: { regras: RegraLinha[] }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [apagadas, setApagadas] = useState<Set<number>>(new Set());
  const visiveis = regras.filter((r) => !apagadas.has(r.id));
  const ultima = visiveis[0];

  async function apagar(id: number) {
    setApagadas((s) => new Set(s).add(id));
    await fetch(`/api/regras/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <section aria-labelledby="regras">
      {/* Computador: últimas regras */}
      <div className="hidden min-[760px]:block">
        <div className="flex items-baseline justify-between border-b-[1.5px] border-texto pb-2 text-[12px] font-extrabold tracking-[0.08em]">
          <h2 id="regras">REGRAS AUTOMÁTICAS · {visiveis.length}</h2>
          <button type="button" onClick={() => setAberta(true)} className="min-h-9 font-bold underline underline-offset-2">ver todas</button>
        </div>
        <ul>
          {visiveis.slice(0, 4).map((r) => (
            <Linha key={r.id} r={r} />
          ))}
        </ul>
        {visiveis.length === 0 && <p className="py-3 text-[14px] text-apagado">As regras aparecem na primeira importação.</p>}
      </div>

      {/* Celular: linha com seta */}
      <button type="button" onClick={() => setAberta(true)} className="flex w-full items-center justify-between border-b border-linha py-4 text-left min-[760px]:hidden">
        <span>
          <span className="block text-[17px] font-bold">Regras automáticas</span>
          <span className="block text-[14px] text-apagado">
            {visiveis.length} regras{ultima && <> · última: {ultima.padrao} → {ultima.categoriaNome}</>}
          </span>
        </span>
        <span aria-hidden="true" className="text-[20px]">→</span>
      </button>

      <Dialogo aberto={aberta} aoFechar={() => setAberta(false)} titulo={`Regras automáticas · ${visiveis.length}`}>
        <p className="mb-3 text-[14px] text-apagado">Cada regra categoriza sozinha os gastos cuja descrição contém o trecho. Crie novas escolhendo a categoria de um gasto com &ldquo;usar sempre&rdquo;.</p>
        <ul className="max-h-[60dvh] overflow-y-auto">
          {visiveis.map((r) => (
            <Linha key={r.id} r={r} aoApagar={() => void apagar(r.id)} />
          ))}
        </ul>
      </Dialogo>
    </section>
  );
}
