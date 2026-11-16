"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GrupoDuplicado } from "@/lib/duplicados-db";
import { dataCurta, valor } from "@/lib/format";
import { descricaoCurta } from "@/lib/padrao";

const FONTE = { arquivo: "veio de arquivo", banco: "veio do banco", manual: "lançado à mão" } as const;

/**
 * Cada caso: os lançamentos iguais lado a lado. "É duplicado" apaga as cópias (fica o que tem a sua categoria);
 * "São gastos diferentes" guarda a decisão e o caso não volta.
 */
export function ConferirDuplicados({ grupos }: { grupos: GrupoDuplicado[] }) {
  const router = useRouter();
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [saindo, setSaindo] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const visiveis = grupos.filter((g) => !feitos.has(g.chave));

  async function decidir(g: GrupoDuplicado, decisao: "apagar_copias" | "diferentes", fica?: number) {
    setSalvando(g.chave);
    setAviso(null);
    const res = await fetch("/api/duplicados", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: g.linhas.map((l) => l.id), decisao, fica }),
    }).catch(() => null);
    setSalvando(null);
    if (res?.status === 401) return router.push("/entrar?next=/gastos/duplicados");
    if (!res?.ok) return setAviso({ tom: "erro", texto: res?.status === 409 ? "Esse caso mudou. Recarregue a tela." : "Não deu para salvar. Tente de novo." });
    const j = (await res.json()) as { apagadas: number };
    const nome = descricaoCurta(g.linhas[0].descricaoOriginal);
    setAviso({
      tom: "ok",
      texto: decisao === "diferentes" ? `${nome}: ficam os ${g.linhas.length}. Não pergunto de novo.` : `${nome}: ${j.apagadas === 1 ? "1 cópia apagada" : `${j.apagadas} cópias apagadas`}, ficou um.`,
    });
    setSaindo(g.chave);
    setTimeout(() => {
      setFeitos((s) => new Set(s).add(g.chave));
      setSaindo(null);
    }, 280);
    router.refresh();
  }

  return (
    <div>
      <p className="text-[15px] text-apagado" aria-live="polite" data-testid="dup-resumo">
        {visiveis.length === 0
          ? "Nenhum possível duplicado. Tudo certo por aqui."
          : `${visiveis.length === 1 ? "1 caso" : `${visiveis.length} casos`} com a mesma conta e o mesmo nome no mesmo dia (ou com poucos dias de diferença, quando um veio do arquivo e o outro do banco). Duas compras iguais podem ser reais: confira antes.`}
      </p>
      {aviso && (
        <p role="status" className={`mt-3 rounded-campo px-3 py-2 text-[14px] font-semibold ${aviso.tom === "erro" ? "text-estouro" : "bg-campo"}`}>
          {aviso.texto}
        </p>
      )}
      <ul className="mt-4">
        {visiveis.map((g) => (
          <li key={g.chave} data-saindo={saindo === g.chave ? "sim" : undefined} className="recolher border-b border-linha">
            <section aria-label={`Possível duplicado: ${descricaoCurta(g.linhas[0].descricaoOriginal)}`} className="py-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="min-w-0 truncate text-[16px] font-bold uppercase">{descricaoCurta(g.linhas[0].descricaoOriginal)}</h2>
                {g.tipo === "igual" && <span className="valor shrink-0 text-[15px] font-bold">{valor(g.linhas[0].valorCentavos)}</span>}
              </div>
              <p className="text-[13px] text-apagado">
                {g.tipo === "igual"
                  ? `${dataCurta(g.linhas[0].data)} · ${g.linhas[0].contaNome} · ${g.linhas.length} lançamentos iguais`
                  : `${g.linhas[0].contaNome} · a mesma compra veio do arquivo e do banco, com o valor ou o dia diferente`}
              </p>
              <ul className="mt-3 grid gap-2 min-[760px]:grid-cols-2">
                {g.linhas.map((l) => (
                  <li key={l.id} className={`rounded-campo border px-3 py-2 text-[13px] ${l.id === g.fica ? "border-texto" : "border-linha"}`}>
                    <span className="block truncate font-semibold" title={l.descricaoOriginal}>
                      {l.descricaoOriginal}
                    </span>
                    {g.tipo === "entre_fontes" && (
                      <span className="flex justify-between gap-2">
                        <span>{dataCurta(l.data)}</span>
                        <span className="valor font-bold">{valor(l.valorCentavos)}</span>
                      </span>
                    )}
                    <span className="block text-apagado">
                      {FONTE[l.fonte]} · {l.categoriaNome ?? "sem categoria"}
                      {l.origem === "manual" && l.categoriaNome ? " (sua escolha)" : ""}
                    </span>
                    {g.tipo === "igual" && l.id === g.fica && <span className="mt-0.5 block font-semibold">fica se for duplicado</span>}
                    {g.tipo === "entre_fontes" && (
                      <button
                        type="button"
                        disabled={salvando !== null}
                        onClick={() => void decidir(g, "apagar_copias", l.id)}
                        className="mt-2 inline-flex min-h-11 items-center rounded-campo bg-texto px-3 text-[13px] font-bold text-fundo disabled:opacity-60"
                      >
                        É duplicado: ficar com este
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                {g.tipo === "igual" && (
                  <button
                    type="button"
                    disabled={salvando !== null}
                    onClick={() => void decidir(g, "apagar_copias")}
                    className="inline-flex min-h-11 items-center rounded-campo bg-texto px-4 text-[14px] font-bold text-fundo disabled:opacity-60"
                  >
                    É duplicado: apagar a cópia
                  </button>
                )}
                <button
                  type="button"
                  disabled={salvando !== null}
                  onClick={() => void decidir(g, "diferentes")}
                  className="inline-flex min-h-11 items-center rounded-campo border-[1.5px] border-texto px-4 text-[14px] font-bold disabled:opacity-60"
                >
                  São gastos diferentes
                </button>
              </div>
            </section>
          </li>
        ))}
      </ul>
    </div>
  );
}
