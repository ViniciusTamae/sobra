import type { ReactNode } from "react";

/**
 * Recria a tela do zero quando o mês (?mes=) muda: as barras voltam a crescer desde o começo e nenhum
 * componente guarda estado (valores, seleção) do mês anterior. Outros filtros não recriam a tela.
 */
export async function ChaveDoMes({ searchParams, children }: { searchParams: Promise<{ mes?: string | string[] }>; children: ReactNode }) {
  const { mes } = await searchParams;
  return (
    <div key={String(mes ?? "hoje")} data-mes-tela={String(mes ?? "hoje")} className="animar-entrada">
      {children}
    </div>
  );
}
