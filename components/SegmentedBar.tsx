"use client";

import { cascata } from "./cascata";

/**
 * Barra única dividida por categoria (no lugar de pizza). Cada pedaço cresce depois do anterior.
 * `destaque`: índice do pedaço em foco (os outros esmaecem); `aoDestacar` liga o passar do mouse/toque.
 */
export function SegmentedBar({
  partes,
  altura = 20,
  rotulo,
  destaque = null,
  aoDestacar,
}: {
  partes: { chave: string; cor: string; valor: number; nome: string }[];
  altura?: number;
  rotulo: string;
  destaque?: number | null;
  aoDestacar?: (i: number | null) => void;
}) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (total <= 0) return null;
  const visiveis = partes.filter((p) => p.valor > 0);
  return (
    <div role="img" aria-label={rotulo} className="flex w-full gap-[2px] overflow-hidden rounded-[6px]" style={{ height: altura }} onPointerLeave={(e) => e.pointerType === "mouse" && aoDestacar?.(null)}>
      {visiveis.map((p, i) => (
        <div
          key={p.chave}
          title={p.nome}
          data-destaque={destaque === null ? undefined : destaque === i ? "sim" : "nao"}
          onPointerEnter={(e) => e.pointerType === "mouse" && aoDestacar?.(i)}
          className="cascata-x transition-opacity duration-200 data-[destaque=nao]:opacity-30"
          style={{ flex: `${p.valor} 1 0`, background: p.cor, minWidth: 3, ...cascata(i, visiveis.length) }}
        />
      ))}
    </div>
  );
}
