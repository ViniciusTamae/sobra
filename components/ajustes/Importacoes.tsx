"use client";

import { useState } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";
import { dataCurta } from "@/lib/format";

export type ImportacaoLinha = { id: number; arquivo: string; criadoEm: string; contaTipo: "cartao" | "conta"; linhasNovas: number };

/** "Importações · 8 arquivos" → lista completa. */
export function Importacoes({ importacoes }: { importacoes: ImportacaoLinha[] }) {
  const [aberta, setAberta] = useState(false);
  const ultima = importacoes[0];
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} className="flex w-full items-center justify-between border-b border-linha py-4 text-left">
        <span>
          <span className="block text-[16px] font-bold">Importações · {importacoes.length} {importacoes.length === 1 ? "arquivo" : "arquivos"}</span>
          {ultima && <span className="block text-[14px] text-apagado">última em {dataCurta(ultima.criadoEm.slice(0, 10))}</span>}
        </span>
        <span aria-hidden="true" className="text-[20px]">→</span>
      </button>
      <Dialogo aberto={aberta} aoFechar={() => setAberta(false)} titulo="Importações">
        {importacoes.length === 0 ? (
          <p className="text-apagado">Nenhum arquivo importado ainda.</p>
        ) : (
          <ul className="max-h-[60dvh] overflow-y-auto">
            {importacoes.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-4 border-b border-linha py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{i.arquivo}</span>
                  <span className="block text-[12px] text-apagado">
                    {dataCurta(i.criadoEm.slice(0, 10))} · {i.contaTipo === "cartao" ? "fatura do cartão" : "extrato da conta"}
                  </span>
                </span>
                <span className="valor text-[14px] font-bold">+{i.linhasNovas}</span>
              </li>
            ))}
          </ul>
        )}
      </Dialogo>
    </>
  );
}
