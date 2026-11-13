"use client";

import { useState } from "react";
import { SegmentedBar } from "@/components/SegmentedBar";
import { cascata } from "@/components/cascata";

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export type FatiaLegenda = { chave: string; nome: string; cor: string; centavos: number };

/**
 * "Para onde foi o dinheiro": barra em cascata + legenda amarrada a ela.
 * Cada linha da legenda acende quando o pedaço dela termina de crescer; passar o mouse (ou tocar) num
 * pedaço ou numa linha destaca o par e esmaece o resto.
 */
export function BarraELegenda({ fatias, rotulo }: { fatias: FatiaLegenda[]; rotulo: string }) {
  const [destaque, setDestaque] = useState<number | null>(null);
  const visiveis = fatias.filter((f) => f.centavos > 0);
  return (
    <>
      <div className="mt-6">
        <SegmentedBar
          altura={44}
          rotulo={rotulo}
          partes={visiveis.map((f) => ({ chave: f.chave, cor: f.cor, valor: f.centavos, nome: f.nome }))}
          destaque={destaque}
          aoDestacar={setDestaque}
        />
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[16px] min-[760px]:grid-cols-3 min-[760px]:text-[15px]" onPointerLeave={(e) => e.pointerType === "mouse" && setDestaque(null)}>
        {visiveis.map((f, i) => (
          <li key={f.chave} className="cascata-acender" style={cascata(i, visiveis.length)}>
            <button
              type="button"
              aria-pressed={destaque === i}
              onPointerEnter={(e) => e.pointerType === "mouse" && setDestaque(i)}
              // Só o foco do teclado destaca; no toque quem decide é o clique (senão foco + clique se anulam)
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && setDestaque(i)}
              onBlur={() => setDestaque(null)}
              onClick={() => setDestaque((d) => (d === i ? null : i))}
              data-destaque={destaque === null ? undefined : destaque === i ? "sim" : "nao"}
              className="flex min-h-9 w-full items-center gap-2.5 text-left transition-opacity duration-200 data-[destaque=nao]:opacity-40"
            >
              <span className="size-3 shrink-0 rounded-[2px]" style={{ background: f.cor }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{f.nome}</span>
              <span className="valor font-bold">{inteiro.format(Math.round(f.centavos / 100))}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
