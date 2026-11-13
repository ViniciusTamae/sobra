"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { paraCentavos } from "@/lib/parse/normalize";
import { nomeMes, reaisInteiros, valor } from "@/lib/format";
import { SugerirOrcamentos } from "./SugerirOrcamentos";
import { ExcluirCategoria } from "./ExcluirCategoria";
import { Dialogo } from "@/components/gastos/Dialogo";
import { cascata } from "@/components/cascata";

export type LinhaCategoria = {
  id: number;
  nome: string;
  cor: string;
  tipo: "fixo" | "variavel" | "receita";
  orcamentoCentavos: number | null;
  gastoMesCentavos: number;
  quantidadeGastos: number;
};

const ROTULO_TIPO = { fixo: "fixo", variavel: "variável", receita: "receita" } as const;
const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

function EtiquetaTipo({ c, aoTrocar }: { c: LinhaCategoria; aoTrocar: () => void }) {
  const base = "inline-flex min-h-8 items-center rounded-full px-3 text-[13px] font-semibold";
  // Área de toque de 44 px em volta da etiqueta (o visual continua pequeno).
  if (c.tipo === "receita") return <span className={`${base} border border-dashed border-linha text-apagado`}>receita</span>;
  return (
    <button
      type="button"
      onClick={aoTrocar}
      aria-label={`${c.nome}: ${ROTULO_TIPO[c.tipo]}. Trocar para ${c.tipo === "fixo" ? "variável" : "fixo"}`}
      className="group inline-flex min-h-11 items-center"
    >
      <span
        className={`${base} transition-colors duration-150 ${
          c.tipo === "fixo" ? "bg-texto text-fundo group-hover:opacity-85" : "border border-linha text-apagado group-hover:border-texto group-hover:bg-campo group-hover:text-texto"
        }`}
      >{ROTULO_TIPO[c.tipo]}</span>
    </button>
  );
}

function BarraOrcamento({ c, i = 0, total = 0 }: { c: LinhaCategoria; i?: number; total?: number }) {
  if (!c.orcamentoCentavos) {
    return <p className="text-[12px] text-apagado">{c.gastoMesCentavos > 0 ? `${reaisInteiros(c.gastoMesCentavos)} · sem orçamento` : "—"}</p>;
  }
  const pct = Math.round((c.gastoMesCentavos / c.orcamentoCentavos) * 100);
  const estourou = c.gastoMesCentavos > c.orcamentoCentavos;
  return (
    <div>
      <div className="h-[7px] overflow-hidden rounded-full bg-vazio" role="img" aria-label={`${pct}% do orçamento`}>
        <div className="cascata-x h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(.2,.7,.2,1)]" style={{ width: `${Math.min(100, pct)}%`, background: estourou ? "var(--over)" : c.cor, ...cascata(i, total, 250) }} />
      </div>
      <p className={`mt-1 text-[12px] ${estourou ? "font-bold text-estouro" : "text-apagado"}`}>
        {reaisInteiros(c.gastoMesCentavos)} · {pct}%{estourou && ` — passou ${reaisInteiros(c.gastoMesCentavos - c.orcamentoCentavos)}`}
      </p>
    </div>
  );
}

type Edicao = { modo: "nova" } | { modo: "editar"; c: LinhaCategoria };

/** Categorias e orçamento: tipo (fixo entra na meta), orçamento por mês e barra do mês (vermelha acima de 100%). */
export function Categorias({ categorias, mes, cores }: { categorias: LinhaCategoria[]; mes: string; cores: string[] }) {
  const router = useRouter();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [tiposLocais, setTiposLocais] = useState<Record<number, LinhaCategoria["tipo"]>>({});

  async function trocarTipo(c: LinhaCategoria) {
    const novo = c.tipo === "fixo" ? "variavel" : "fixo";
    setTiposLocais((t) => ({ ...t, [c.id]: novo }));
    await fetch(`/api/categorias/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: novo }) });
    router.refresh();
  }

  async function salvar(form: FormData) {
    setErro(null);
    const nome = String(form.get("nome") ?? "").trim();
    const cor = String(form.get("cor") ?? "");
    const tipo = String(form.get("tipo") ?? "variavel");
    const orcTexto = String(form.get("orcamento") ?? "").trim();
    let orcamentoCentavos: number | null = null;
    if (orcTexto) {
      try {
        orcamentoCentavos = paraCentavos(orcTexto);
      } catch {
        return setErro("Orçamento inválido. Ex.: 450 ou 1.000,00");
      }
      if (orcamentoCentavos < 0) return setErro("Orçamento não pode ser negativo.");
    }
    if (nome.length < 2) return setErro("Nome com pelo menos 2 letras.");
    if (!cor) return setErro("Escolha uma cor. Se não houver nenhuma livre, recolora ou apague outra categoria.");

    setSalvando(true);
    const res =
      edicao?.modo === "editar"
        ? await fetch(`/api/categorias/${edicao.c.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome, cor, ...(edicao.c.tipo !== "receita" ? { tipo } : {}), orcamentoCentavos }),
          })
        : await fetch("/api/categorias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, cor, tipo }) }).then(
            async (r) => {
              if (!r.ok || orcamentoCentavos === null) return r;
              const { id } = (await r.json()) as { id: number };
              return fetch(`/api/categorias/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orcamentoCentavos }) });
            },
          );
    setSalvando(false);
    if (res.status === 409) {
      const j = (await res.json().catch(() => ({}))) as { erro?: string };
      return setErro(j.erro ? `${j.erro[0].toUpperCase()}${j.erro.slice(1)}.` : "Já existe uma categoria assim.");
    }
    if (!res.ok) return setErro("Não deu para salvar. Confira os campos.");
    setEdicao(null);
    router.refresh();
  }

  // Fixas primeiro; o resto na ordem de sempre (sort é estável).
  const lista = categorias
    .map((c) => ({ ...c, tipo: tiposLocais[c.id] ?? c.tipo }))
    .sort((a, b) => Number(b.tipo === "fixo") - Number(a.tipo === "fixo"));
  const atual = edicao?.modo === "editar" ? edicao.c : null;
  // Cada categoria tem uma cor só dela: o seletor mostra a cor atual (ao editar) e as livres.
  const usadasPorOutras = new Set(categorias.filter((c) => c.id !== atual?.id).map((c) => c.cor.toUpperCase()));
  const livres = cores.filter((c) => !usadasPorOutras.has(c.toUpperCase()));
  const coresDisponiveis = atual && !livres.some((c) => c.toUpperCase() === atual.cor.toUpperCase()) ? [atual.cor, ...livres] : livres;

  return (
    <section aria-labelledby="categorias">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="categorias" className="text-[17px] font-bold">Categorias e orçamento</h2>
        <div className="hidden items-center gap-5 min-[760px]:flex">
          <SugerirOrcamentos />
          <button type="button" onClick={() => (setErro(null), setEdicao({ modo: "nova" }))} className="min-h-11 font-bold underline underline-offset-4">
            + Nova categoria
          </button>
        </div>
      </div>
      <p className="mt-1 text-[13px] text-apagado">
        Fixo entra no cálculo da meta da reserva. A barra compara o orçamento com o gasto de {nomeMes(mes, true)}. Toque numa categoria para editar.
      </p>
      <SugerirOrcamentos className="mt-3 w-full justify-center min-[760px]:hidden" />

      <table className="mt-3 w-full table-fixed text-[15px]">
        <colgroup>
          <col />
          <col className="w-[96px]" />
          <col className="w-[92px] min-[760px]:w-[104px]" />
          <col className="hidden w-[38%] min-[1000px]:table-column" />
        </colgroup>
        <thead>
          <tr className="border-b-[1.5px] border-texto text-left text-[12px] tracking-[0.08em]">
            <th className="py-2 pr-3 font-extrabold">CATEGORIA</th>
            <th className="py-2 pr-3 font-extrabold">TIPO</th>
            <th className="py-2 pr-3 text-right font-extrabold whitespace-nowrap">POR MÊS</th>
            <th className="hidden w-[38%] py-2 font-extrabold min-[1000px]:table-cell">{nomeMes(mes, true).toUpperCase()}</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((c, i) => (
            <tr key={c.id} className="border-b border-linha align-middle">
              <td className="py-3 pr-3">
                <button type="button" onClick={() => (setErro(null), setEdicao({ modo: "editar", c }))} className="group flex min-h-11 w-full min-w-0 items-center gap-2.5 text-left font-semibold" title={c.nome}>
                  <span className="size-3 shrink-0 rounded-[2px]" style={{ background: c.cor }} aria-hidden="true" />
                  <span className="min-w-0 truncate decoration-2 underline-offset-4 group-hover:underline">{c.nome}</span>
                </button>
              </td>
              <td className="py-3 pr-3">
                <EtiquetaTipo c={c} aoTrocar={() => void trocarTipo(c)} />
              </td>
              <td className="valor py-3 pr-3 text-right font-bold">
                <button type="button" onClick={() => (setErro(null), setEdicao({ modo: "editar", c }))} className="min-h-11 decoration-2 underline-offset-4 hover:underline" aria-label={`Orçamento de ${c.nome}`}>
                  {c.orcamentoCentavos ? <><span className="hidden min-[760px]:inline">R$ </span>{inteiro.format(Math.round(c.orcamentoCentavos / 100))}</> : <span className="font-normal text-apagado">—</span>}
                </button>
              </td>
              <td className="hidden py-3 min-[1000px]:table-cell">
                <BarraOrcamento c={c} i={i} total={lista.length} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={() => (setErro(null), setEdicao({ modo: "nova" }))} className="mt-4 min-h-11 font-bold underline underline-offset-4 min-[760px]:hidden">
        + Nova categoria
      </button>

      <Dialogo aberto={edicao !== null} aoFechar={() => setEdicao(null)} titulo={atual ? `Editar ${atual.nome}` : "Nova categoria"}>
        {edicao && (
          <form action={salvar} className="flex flex-col gap-4" noValidate key={atual?.id ?? "nova"}>
            <div>
              <label htmlFor="cat-nome" className="mb-1.5 block text-[14px] font-bold">Nome</label>
              <input id="cat-nome" name="nome" defaultValue={atual?.nome ?? ""} maxLength={40} autoFocus className="min-h-12 w-full rounded-campo border border-linha bg-campo px-4 focus:border-texto focus:outline-none" />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-[14px] font-bold">Cor</legend>
              <div className="flex flex-wrap gap-2">
                {coresDisponiveis.map((cor, i) => (
                  <label key={cor} className="relative">
                    <input type="radio" name="cor" value={cor} defaultChecked={atual ? atual.cor.toUpperCase() === cor.toUpperCase() : i === 0} className="peer sr-only" />
                    <span className="block size-9 cursor-pointer rounded-[6px] ring-texto ring-offset-2 ring-offset-fundo peer-checked:ring-2 peer-focus-visible:ring-2" style={{ background: cor }} aria-label={cor} />
                  </label>
                ))}
              </div>
            </fieldset>
            {atual?.tipo !== "receita" && (
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="mb-1.5 text-[14px] font-bold">Tipo</legend>
                {(["fixo", "variavel"] as const).map((t) => (
                  <label key={t}>
                    <input type="radio" name="tipo" value={t} defaultChecked={(atual?.tipo ?? "variavel") === t} className="peer sr-only" />
                    <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-campo border border-linha font-semibold peer-checked:border-texto peer-checked:bg-texto peer-checked:text-fundo peer-focus-visible:outline-2">
                      {ROTULO_TIPO[t]}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <div>
              <label htmlFor="cat-orc" className="mb-1.5 block text-[14px] font-bold">Orçamento por mês (R$)</label>
              <input id="cat-orc" name="orcamento" inputMode="decimal" placeholder="sem orçamento" defaultValue={atual?.orcamentoCentavos ? valor(atual.orcamentoCentavos) : ""}
                className="valor min-h-12 w-full rounded-campo border border-linha bg-campo px-4 focus:border-texto focus:outline-none" />
              <p className="mt-1.5 text-[12px] text-apagado">Deixe vazio para não ter orçamento. Fica guardado cifrado.</p>
            </div>
            {erro && <p role="alert" className="text-[14px] font-semibold text-estouro">{erro}</p>}
            <button type="submit" disabled={salvando} className="min-h-[52px] rounded-campo bg-cta text-[17px] font-extrabold text-cta-texto disabled:opacity-60">
              {salvando ? "Salvando…" : "Salvar"}
            </button>
            {atual && (
              <ExcluirCategoria
                key={atual.id}
                categoria={atual.nome}
                quantidade={atual.quantidadeGastos}
                protegida={atual.nome === "Investimentos/Reserva"}
                outras={categorias.filter((c) => c.id !== atual.id).map(({ id, nome }) => ({ id, nome }))}
                aoExcluir={async (moverPara) => {
                  const res = await fetch(`/api/categorias/${atual.id}`, {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ moverPara }),
                  }).catch(() => null);
                  if (res?.status === 401) {
                    router.push("/entrar?next=/ajustes");
                    return null;
                  }
                  if (!res?.ok) {
                    const j = (await res?.json().catch(() => ({}))) as { erro?: string } | undefined;
                    return j?.erro ? `${j.erro[0].toUpperCase()}${j.erro.slice(1)}.` : "Não deu para excluir. Tente de novo.";
                  }
                  setEdicao(null);
                  router.refresh();
                  return null;
                }}
              />
            )}
          </form>
        )}
      </Dialogo>
    </section>
  );
}
