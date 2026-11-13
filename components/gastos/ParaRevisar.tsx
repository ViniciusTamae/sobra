"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { sugerirPadrao } from "@/lib/padrao";
import { ehTransferencia } from "@/lib/privacidade";
import type { Transacao } from "@/lib/transacoes";
import { dataCurta, reais } from "@/lib/format";
import { descricaoCurta } from "@/lib/padrao";
import { Dialogo } from "./Dialogo";
import { TrocarCategoria, type OpcaoCategoria } from "./TrocarCategoria";
import { semMovimento } from "@/components/NumeroAnimado";

/** Bloco "Para revisar" (computador): gastos sem categoria, com escolha em um clique. A IA (Parte 4) vai preencher o palpite. */
export function ParaRevisar({
  pendentes,
  categorias,
  mes,
  iaLigada = false,
}: {
  pendentes: Transacao[];
  categorias: OpcaoCategoria[];
  mes?: string;
  iaLigada?: boolean;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState<Transacao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pedindo, setPedindo] = useState(false);
  const [saindo, setSaindo] = useState<number | null>(null);
  /** O item resolvido desliza e encolhe; depois a lista recarrega sem ele. */
  function sair(id: number) {
    setSaindo(id);
    setTimeout(() => router.refresh(), semMovimento() ? 0 : 420);
  }
  // Só o que pode ir para a IA: gastos sem categoria que não são Pix/transferência para pessoas.
  const semPalpite = pendentes.filter((t) => t.categoriaId === null && t.valorCentavos < 0 && !ehTransferencia(t.descricaoOriginal)).length;
  const nomeDe = (id: number | null) => categorias.find((c) => c.id === id)?.nome ?? "";

  /** "✓ Delivery": confirma o palpite da IA com um clique (e cria a regra, como no design). */
  async function confirmar(t: Transacao) {
    if (t.categoriaId === null) return;
    const res = await fetch(`/api/transacoes/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoriaId: t.categoriaId, criarRegra: { padrao: sugerirPadrao(t.descricaoOriginal) } }),
    });
    setAviso(res.ok ? `Confirmado: ${nomeDe(t.categoriaId)}. Regra criada para os próximos.` : "Não deu para confirmar. Tente de novo.");
    if (res.ok) sair(t.id);
    else router.refresh();
  }

  async function pedirPalpites() {
    if (!mes) return;
    setPedindo(true);
    setAviso(null);
    const res = await fetch("/api/categorizar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mes }) });
    setPedindo(false);
    if (!res.ok) return setAviso("A IA não respondeu agora. Tente mais tarde.");
    const r = (await res.json()) as { categorizadas: number; paraRevisar: number; naoEnviadas: number; erro?: string };
    setAviso(
      r.erro
        ? `A IA falhou: ${r.erro}`
        : `IA: ${r.categorizadas} categorizados, ${r.paraRevisar} com palpite para confirmar${r.naoEnviadas ? `; ${r.naoEnviadas} Pix para pessoas ficam com você (não vão para a IA)` : ""}.`,
    );
    router.refresh();
  }

  return (
    <section className="rounded-painel bg-revisar p-5" aria-labelledby="revisar">
      <div className="flex items-center justify-between">
        <h2 id="revisar" className="text-[17px] font-bold">Para revisar</h2>
        {/* key = número: quando muda, o contador pulsa */}
        <span key={pendentes.length} data-contador-revisar className="pop grid size-7 place-items-center rounded-full bg-texto text-[13px] font-bold text-fundo">
          {pendentes.length}
        </span>
      </div>
      <p className="mt-1 border-b border-revisar-linha pb-3 text-[13px] text-apagado">
        {pendentes.length > 0 ? "A IA chutou a categoria (ou não soube). Confirme ou troque com um clique; 'usar sempre' vale para as próximas importações." : "Tudo categorizado neste mês."}
      </p>
      {iaLigada && semPalpite > 0 && (
        <button type="button" onClick={() => void pedirPalpites()} disabled={pedindo} className="mt-3 min-h-10 w-full rounded-campo border-[1.5px] border-texto text-[14px] font-bold disabled:opacity-60">
          {pedindo ? "A IA está pensando…" : `Pedir palpites à IA (${semPalpite})`}
        </button>
      )}
      {aviso && <p role="status" className="mt-3 text-[13px] font-semibold">{aviso}</p>}
      <ul>
        {pendentes.slice(0, 6).map((t) => (
          <li key={t.id} data-saindo={saindo === t.id ? "sim" : undefined} className="recolher border-b border-revisar-linha last:border-0">
            <div className="py-3">
            <div className="flex justify-between gap-3 text-[14px]">
              <span className="min-w-0 truncate font-bold uppercase" title={t.descricaoOriginal}>{descricaoCurta(t.descricaoOriginal)}</span>
              <span className="valor shrink-0 font-bold">{reais(t.valorCentavos)}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-apagado">
              <span>
                {dataCurta(t.data)} · {t.contaNome}
                {t.precisaRevisao && t.confiancaIA !== null && <> · IA {Math.round(t.confiancaIA * 100)}%</>}
              </span>
              <span className="flex gap-1.5">
                {t.precisaRevisao && t.categoriaId !== null && (
                  <button type="button" onClick={() => void confirmar(t)} className="min-h-9 rounded-full bg-texto px-3 text-[13px] font-semibold text-fundo hover:opacity-85" aria-label={`Confirmar ${nomeDe(t.categoriaId)} para ${t.descricaoOriginal}`}>
                    ✓ {nomeDe(t.categoriaId)}
                  </button>
                )}
                <button type="button" onClick={() => (setAviso(null), setAberta(t))} className="min-h-9 rounded-full border border-dashed border-texto px-3 text-[13px] font-semibold hover:bg-campo text-texto">
                  {t.precisaRevisao && t.categoriaId !== null ? "outra…" : "escolher…"}
                </button>
              </span>
            </div>
            </div>
          </li>
        ))}
      </ul>
      {pendentes.length > 6 && <p className="mt-2 text-[13px] text-apagado">e mais {pendentes.length - 6} no filtro &quot;Sem categoria&quot;.</p>}

      <Dialogo aberto={aberta !== null} aoFechar={() => setAberta(null)} titulo="Escolher categoria" tamanho="largo">
        {aberta && (
          <>
            <p className="mb-4 text-[15px] font-bold uppercase [overflow-wrap:anywhere]">
              {aberta.descricaoOriginal} · {reais(aberta.valorCentavos)}
            </p>
            <TrocarCategoria
              key={aberta.id}
              transacaoId={aberta.id}
              descricao={aberta.descricaoOriginal}
              categoriaAtual={aberta.precisaRevisao ? aberta.categoriaId : null}
              palpite={aberta.precisaRevisao ? { alternativas: aberta.alternativasIA, confianca: aberta.confiancaIA } : undefined}
              iaLigada={iaLigada}
              categorias={categorias}
              atualizar={false}
              aoTerminar={(m) => {
                const id = aberta.id;
                setAberta(null);
                setAviso(m);
                sair(id);
              }}
            />
          </>
        )}
      </Dialogo>
    </section>
  );
}
