"use client";

import { useEffect, useState } from "react";

/** "Combina com 12 gastos sem categoria em 5 meses": o que o trecho pegaria hoje (fora este gasto). */
export function useAlcanceDoTrecho(padrao: string, excluirId: number | null, ligado: boolean) {
  const [r, setR] = useState<{ padrao: string; gastos: number; meses: number; invalido?: boolean } | null>(null);
  useEffect(() => {
    if (!ligado || padrao.trim().length === 0) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const res = await fetch(`/api/regras/previa?padrao=${encodeURIComponent(padrao)}${excluirId ? `&excluir=${excluirId}` : ""}`, { signal: ctrl.signal }).catch(() => null);
      const j = res?.ok ? ((await res.json().catch(() => null)) as { gastos: number; meses: number; invalido?: boolean } | null) : null;
      if (j) setR({ padrao, ...j });
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [padrao, excluirId, ligado]);
  return r && r.padrao === padrao ? r : null;
}
