"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { paraCentavos } from "@/lib/parse/normalize";
import { hojeSP } from "@/lib/format";
import { Dialogo } from "./Dialogo";

type Opcao = { id: number; nome: string };

const campo = "min-h-12 w-full rounded-campo border border-linha bg-campo px-4 text-[16px] focus:border-texto focus:outline-none";
const rotulo = "mb-1.5 block text-[14px] font-bold";

/** "+ Gasto": botão no cabeçalho (computador) ou flutuante (celular) + formulário. */
export function NovoGasto({ categorias, contas, variante }: { categorias: Opcao[]; contas: Opcao[]; variante: "cabecalho" | "flutuante" }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const contaPadrao = contas.find((c) => c.nome === "Dinheiro")?.id ?? contas[0]?.id;

  async function salvar(form: FormData) {
    setErro(null);
    let centavos: number;
    try {
      centavos = Math.abs(paraCentavos(String(form.get("valor") ?? "")));
    } catch {
      setErro("Valor inválido. Ex.: 42,50");
      return;
    }
    if (centavos === 0) return setErro("O valor não pode ser zero.");
    const descricao = String(form.get("descricao") ?? "").trim();
    if (!descricao) return setErro("Escreva uma descrição.");

    setSalvando(true);
    const res = await fetch("/api/transacoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: String(form.get("data")),
        descricao,
        valorCentavos: form.get("tipo") === "entrada" ? centavos : -centavos,
        categoriaId: form.get("categoria") ? Number(form.get("categoria")) : null,
        contaId: Number(form.get("conta")),
      }),
    });
    setSalvando(false);
    if (res.status === 401) return router.push("/entrar?next=/gastos");
    if (!res.ok) return setErro("Não deu para salvar. Confira os campos e tente de novo.");
    setAberto(false);
    router.refresh();
  }

  return (
    <>
      {variante === "cabecalho" ? (
        <button type="button" onClick={() => setAberto(true)} className="min-h-11 rounded-campo bg-cta px-5 text-[15px] font-bold text-cta-texto">
          + Gasto
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setAberto(true)}
          data-fixo-embaixo
          className="fixed right-5 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 min-h-14 rounded-full bg-cta px-7 text-[18px] font-extrabold text-cta-texto shadow-[0_6px_20px_rgba(0,0,0,0.25)] min-[760px]:hidden"
        >
          + Gasto
        </button>
      )}

      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Lançar na mão">
        {aberto && (
          <form action={salvar} className="flex flex-col gap-4" noValidate>
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="sr-only">Tipo</legend>
              {(["gasto", "entrada"] as const).map((t) => (
                <label key={t} className="relative">
                  <input type="radio" name="tipo" value={t} defaultChecked={t === "gasto"} className="peer sr-only" />
                  <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-campo border border-linha text-[15px] font-semibold peer-checked:border-texto peer-checked:bg-texto peer-checked:text-fundo peer-focus-visible:outline-2">
                    {t === "gasto" ? "Gasto" : "Entrada"}
                  </span>
                </label>
              ))}
            </fieldset>
            <div>
              <label htmlFor="ng-valor" className={rotulo}>Valor (R$)</label>
              <input id="ng-valor" name="valor" inputMode="decimal" autoComplete="off" placeholder="0,00" autoFocus className={`${campo} valor text-[20px] font-bold`} />
            </div>
            <div>
              <label htmlFor="ng-desc" className={rotulo}>Descrição</label>
              <input id="ng-desc" name="descricao" maxLength={200} placeholder="Ex.: feira, pão, estacionamento" className={campo} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ng-data" className={rotulo}>Data</label>
                <input id="ng-data" name="data" type="date" defaultValue={hojeSP()} className={campo} />
              </div>
              <div>
                <label htmlFor="ng-conta" className={rotulo}>Conta</label>
                <select id="ng-conta" name="conta" defaultValue={contaPadrao} className={campo}>
                  {contas.map((c) => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="ng-cat" className={rotulo}>Categoria</label>
              <select id="ng-cat" name="categoria" defaultValue="" className={campo}>
                <option value="">Sem categoria</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </div>
            {erro && <p role="alert" className="text-[14px] font-semibold text-estouro">{erro}</p>}
            <button type="submit" disabled={salvando} className="mt-1 min-h-[52px] rounded-campo bg-cta text-[17px] font-extrabold text-cta-texto disabled:opacity-60">
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </form>
        )}
      </Dialogo>
    </>
  );
}
