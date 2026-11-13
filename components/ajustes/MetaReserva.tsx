"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { paraCentavos } from "@/lib/parse/normalize";
import { dataCurta, reais, reaisInteiros, valor } from "@/lib/format";
import { Dialogo } from "@/components/gastos/Dialogo";

async function patch(corpo: object) {
  return fetch("/api/configuracoes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
}

/** Painel areia: meta = meses × custo fixo médio; seletor − N +; valor já guardado. */
export function MetaReserva({
  metaCentavos,
  fixoMedioCentavos,
  meses,
  guardadoCentavos,
  baseData = null,
  movimento = 0,
}: {
  metaCentavos: number;
  fixoMedioCentavos: number;
  meses: number;
  guardadoCentavos: number;
  baseData?: string | null;
  movimento?: number;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [mesesLocal, setMesesLocal] = useState(meses);
  const [mesesAnterior, setMesesAnterior] = useState(meses);
  if (mesesAnterior !== meses) {
    setMesesAnterior(meses);
    setMesesLocal(meses);
  }
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // A meta muda na hora (otimista); o servidor confirma no refresh.
  const meta = fixoMedioCentavos * mesesLocal || metaCentavos;

  function mudarMeses(n: number) {
    const novo = Math.min(24, Math.max(1, n));
    setMesesLocal(novo);
    startTransition(async () => {
      await patch({ mesesReserva: novo });
      router.refresh();
    });
  }

  async function salvarGuardado(form: FormData) {
    setErro(null);
    let c: number;
    try {
      c = paraCentavos(String(form.get("valor") ?? "") || "0");
    } catch {
      return setErro("Valor inválido. Ex.: 11.585,00");
    }
    if (c < 0) return setErro("Não pode ser negativo.");
    const res = await patch({ reservaAtualCentavos: c });
    if (!res.ok) return setErro("Não deu para salvar.");
    setEditando(false);
    router.refresh();
  }

  return (
    <section aria-labelledby="meta" className="rounded-painel bg-revisar p-5">
      <h2 id="meta" className="text-[14px] text-apagado">Meta da reserva de emergência</h2>
      <p className="num-grande mt-1 text-[48px]" aria-live="polite">{reaisInteiros(meta)}</p>
      <p className="mt-1 text-[14px] text-apagado">
        {fixoMedioCentavos > 0
          ? `${mesesLocal} meses × custo fixo de ~${reaisInteiros(fixoMedioCentavos)}`
          : "Sem gastos fixos ainda: importe seus extratos ou marque categorias como fixo."}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="text-[14px] text-apagado">Meses de reserva</span>
        <div className="inline-flex items-center rounded-campo border border-linha bg-fundo" role="group" aria-label="Meses de reserva">
          <button type="button" onClick={() => mudarMeses(mesesLocal - 1)} disabled={mesesLocal <= 1} aria-label="Menos um mês" className="grid size-11 place-items-center rounded-campo text-[20px] font-bold hover:bg-campo disabled:opacity-40 disabled:hover:bg-transparent">−</button>
          <span className="valor w-8 text-center text-[17px] font-bold" aria-live="polite">{mesesLocal}</span>
          <button type="button" onClick={() => mudarMeses(mesesLocal + 1)} disabled={mesesLocal >= 24} aria-label="Mais um mês" className="grid size-11 place-items-center rounded-campo text-[20px] font-bold hover:bg-campo disabled:opacity-40 disabled:hover:bg-transparent">+</button>
        </div>
        {pendente && <span className="text-[12px] text-apagado">salvando…</span>}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-revisar-linha pt-4 text-[14px]">
        <span>
          Guardado: <strong className="valor">{reaisInteiros(guardadoCentavos)}</strong>
          <span className="block text-[12px] text-apagado">
            {movimento !== 0
              ? `${movimento > 0 ? "+" : "−"} ${reais(movimento)} ${baseData ? `desde ${dataCurta(baseData)}` : "pelos extratos"} (aplicações − resgates)`
              : "atualiza sozinho com aplicações e resgates"}
          </span>
        </span>
        <button type="button" onClick={() => setEditando(true)} className="min-h-11 px-2 font-bold underline underline-offset-4">
          Editar
        </button>
      </div>

      <Dialogo aberto={editando} aoFechar={() => setEditando(false)} titulo="Quanto você tem guardado hoje">
        {editando && (
          <form action={salvarGuardado} className="flex flex-col gap-4" noValidate>
            <label htmlFor="guardado" className="sr-only">Valor guardado (R$)</label>
            <input id="guardado" name="valor" inputMode="decimal" autoFocus defaultValue={guardadoCentavos ? valor(guardadoCentavos) : ""} placeholder="0,00"
              className="valor min-h-12 w-full rounded-campo border border-linha bg-campo px-4 text-[20px] font-bold focus:border-texto focus:outline-none" />
            <p className="text-[13px] text-apagado">Daqui para frente, cada Aplicação do extrato soma e cada Resgate subtrai sozinho.</p>
            {erro && <p role="alert" className="text-[14px] font-semibold text-estouro">{erro}</p>}
            <button type="submit" className="min-h-[52px] rounded-campo bg-cta text-[17px] font-extrabold text-cta-texto">Salvar</button>
          </form>
        )}
      </Dialogo>
    </section>
  );
}
