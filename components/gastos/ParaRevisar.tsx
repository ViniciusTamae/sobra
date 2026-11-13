"use client";

import { useState } from "react";
import type { Transacao } from "@/lib/transacoes";
import { dataCurta, reais } from "@/lib/format";
import { descricaoCurta } from "@/lib/padrao";
import { Dialogo } from "./Dialogo";
import { TrocarCategoria, type OpcaoCategoria } from "./TrocarCategoria";

/** Bloco "Para revisar" (computador): gastos sem categoria, com escolha em um clique. A IA (Parte 4) vai preencher o palpite. */
export function ParaRevisar({ pendentes, categorias }: { pendentes: Transacao[]; categorias: OpcaoCategoria[] }) {
  const [aberta, setAberta] = useState<Transacao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  return (
    <section className="rounded-painel bg-revisar p-5" aria-labelledby="revisar">
      <div className="flex items-center justify-between">
        <h2 id="revisar" className="text-[17px] font-bold">Para revisar</h2>
        <span className="grid size-7 place-items-center rounded-full bg-texto text-[13px] font-bold text-fundo">{pendentes.length}</span>
      </div>
      <p className="mt-1 border-b border-revisar-linha pb-3 text-[13px] text-apagado">
        {pendentes.length > 0 ? "Sem categoria. Escolha com um clique; 'usar sempre' vale para as próximas importações." : "Tudo categorizado neste mês."}
      </p>
      {aviso && <p role="status" className="mt-3 text-[13px] font-semibold">{aviso}</p>}
      <ul>
        {pendentes.slice(0, 6).map((t) => (
          <li key={t.id} className="border-b border-revisar-linha py-3 last:border-0">
            <div className="flex justify-between gap-3 text-[14px]">
              <span className="min-w-0 truncate font-bold uppercase" title={t.descricaoOriginal}>{descricaoCurta(t.descricaoOriginal)}</span>
              <span className="valor shrink-0 font-bold">{reais(t.valorCentavos)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[12px] text-apagado">
              <span>{dataCurta(t.data)} · {t.contaNome}</span>
              <button type="button" onClick={() => (setAviso(null), setAberta(t))} className="min-h-9 rounded-full border border-dashed border-texto px-3 text-[13px] font-semibold text-texto">
                escolher…
              </button>
            </div>
          </li>
        ))}
      </ul>
      {pendentes.length > 6 && <p className="mt-2 text-[13px] text-apagado">e mais {pendentes.length - 6} no filtro &quot;Sem categoria&quot;.</p>}

      <Dialogo aberto={aberta !== null} aoFechar={() => setAberta(null)} titulo="Escolher categoria">
        {aberta && (
          <>
            <p className="mb-4 text-[15px] font-bold uppercase [overflow-wrap:anywhere]">
              {aberta.descricaoOriginal} · {reais(aberta.valorCentavos)}
            </p>
            <TrocarCategoria
              key={aberta.id}
              transacaoId={aberta.id}
              descricao={aberta.descricaoOriginal}
              categoriaAtual={null}
              categorias={categorias}
              aoTerminar={(m) => {
                setAberta(null);
                setAviso(m);
              }}
            />
          </>
        )}
      </Dialogo>
    </section>
  );
}
