"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GrupoPendente } from "@/lib/lote";
import { reaisInteiros } from "@/lib/format";
import { mesAno } from "@/lib/reserva";
import type { OpcaoCategoria } from "./TrocarCategoria";

const gastos = (n: number) => `${n} ${n === 1 ? "gasto" : "gastos"}`;
const meses = (n: number) => `${n} ${n === 1 ? "mês" : "meses"}`;
const periodo = (a: string, b: string) => (a === b ? mesAno(a) : `${mesAno(a)} – ${mesAno(b)}`);

/**
 * Lista de grupos sem categoria (todos os meses). Escolher a categoria de um grupo cria a regra e
 * categoriza todos os gastos dele de uma vez; o grupo sai da lista. "Pular" só esconde até recarregar.
 */
export function CategorizarEmLote({ grupos, categorias }: { grupos: GrupoPendente[]; categorias: OpcaoCategoria[] }) {
  const router = useRouter();
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [saindo, setSaindo] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const visiveis = grupos.filter((g) => !feitos.has(g.padrao));
  const restantes = visiveis.reduce((s, g) => s + g.quantidade, 0);
  const nome = (id: number | null) => categorias.find((c) => c.id === id);

  function tirar(padrao: string) {
    setSaindo(padrao);
    // Espera a linha recolher (.recolher[data-saindo]) antes de tirar da lista
    setTimeout(() => {
      setFeitos((s) => new Set(s).add(padrao));
      setSaindo(null);
    }, 280);
  }

  async function escolher(g: GrupoPendente, cat: OpcaoCategoria) {
    setSalvando(g.padrao);
    setAviso(null);
    const res = await fetch("/api/regras/lote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ padrao: g.padrao, categoriaId: cat.id }),
    }).catch(() => null);
    setSalvando(null);
    if (res?.status === 401) return router.push("/entrar?next=/gastos/categorizar");
    const j = res?.ok ? ((await res.json().catch(() => null)) as { gastos: number; meses: number } | null) : null;
    if (!j) return setAviso({ tom: "erro", texto: "Não deu para salvar. Tente de novo." });
    setAviso({ tom: "ok", texto: `${g.exemplo} → ${cat.nome}: ${gastos(j.gastos)} de ${meses(j.meses)}, e os próximos também.` });
    setAberto(null);
    tirar(g.padrao);
    router.refresh();
  }

  return (
    <div>
      <p className="text-[15px] text-apagado" aria-live="polite" data-testid="lote-resumo">
        {visiveis.length === 0
          ? "Nada sem categoria. Tudo certo por aqui."
          : `${gastos(restantes)} sem categoria em ${visiveis.length} ${visiveis.length === 1 ? "grupo" : "grupos"}. Escolha a categoria de um grupo e todos entram nela, e os próximos também.`}
      </p>
      {aviso && (
        <p role="status" className={`mt-3 rounded-campo px-3 py-2 text-[14px] font-semibold ${aviso.tom === "erro" ? "text-estouro" : "bg-campo"}`}>
          {aviso.texto}
        </p>
      )}
      <ul className="mt-4">
        {visiveis.map((g) => {
          const palpite = nome(g.palpiteId);
          const abertoAqui = aberto === g.padrao;
          return (
            <li key={g.padrao} data-saindo={saindo === g.padrao ? "sim" : undefined} className="recolher border-b border-linha">
              <div className="py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="min-w-0 truncate text-[16px] font-bold uppercase" title={g.padrao}>
                    {g.exemplo}
                  </h2>
                  <span className="valor shrink-0 text-[15px] font-bold">{reaisInteiros(g.totalCentavos)}</span>
                </div>
                <p className="mt-0.5 text-[13px] text-apagado">
                  {gastos(g.quantidade)} · {periodo(g.primeiroMes, g.ultimoMes)}
                  {g.transferencia && " · regra pelo nome, sem IA"}
                </p>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Categoria para ${g.exemplo}`}>
                  {palpite && !abertoAqui && (
                    <button
                      type="button"
                      disabled={salvando !== null}
                      onClick={() => void escolher(g, palpite)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-texto px-3.5 text-[14px] font-semibold hover:bg-campo disabled:opacity-60"
                    >
                      <span className="size-2.5 rounded-[2px]" style={{ background: palpite.cor }} aria-hidden="true" />
                      {palpite.nome}
                      <span className="rounded-[3px] bg-texto px-1 text-[10px] font-extrabold tracking-[0.06em] text-fundo">IA</span>
                    </button>
                  )}
                  {abertoAqui ? (
                    categorias.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        disabled={salvando !== null}
                        onClick={() => void escolher(g, c)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-linha px-3.5 text-[14px] font-semibold hover:border-texto hover:bg-campo disabled:opacity-60"
                      >
                        <span className="size-2.5 rounded-[2px]" style={{ background: c.cor }} aria-hidden="true" />
                        {c.nome}
                      </button>
                    ))
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAberto(g.padrao)}
                      className="inline-flex min-h-11 items-center rounded-full border border-dashed border-texto px-3.5 text-[14px] font-semibold hover:bg-campo"
                    >
                      {palpite ? "Outra categoria…" : "Escolher categoria"}
                    </button>
                  )}
                  <button type="button" onClick={() => tirar(g.padrao)} className="inline-flex min-h-11 items-center px-2 text-[14px] font-semibold text-apagado underline underline-offset-4">
                    Pular
                  </button>
                </div>
                {salvando === g.padrao && <p className="mt-2 text-[12px] text-apagado">salvando…</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
