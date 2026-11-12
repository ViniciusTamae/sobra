"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Reserva } from "@/lib/metrics";
import { paraCentavos } from "@/lib/parse/normalize";
import { reaisInteiros, valor } from "@/lib/format";
import { Dialogo } from "@/components/gastos/Dialogo";

function texto(r: Reserva) {
  if (r.metaCentavos === 0) return "Sem gastos fixos ainda para calcular a meta.";
  const base = `${reaisInteiros(r.atualCentavos)} de ${reaisInteiros(r.metaCentavos)}`;
  if (r.faltamMeses === 0) return `${base} · meta batida`;
  if (r.faltamMeses === null) return `${base} · guarde parte da sobra para avançar`;
  if (r.faltamMeses > 60) return `${base} · no ritmo atual, mais de 5 anos`;
  return `${base} · faltam ~${r.faltamMeses} ${r.faltamMeses === 1 ? "mês" : "meses"}`;
}

/** Reserva de emergência em 10 blocos (cada um = 10% da meta). Tocar abre a edição do valor guardado. */
export function ReservaBloco({ reserva, mesesReserva }: { reserva: Reserva; mesesReserva: number }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form: FormData) {
    setErro(null);
    let centavos: number;
    try {
      centavos = paraCentavos(String(form.get("valor") ?? "0") || "0");
    } catch {
      return setErro("Valor inválido. Ex.: 11.585,00");
    }
    if (centavos < 0) return setErro("O valor guardado não pode ser negativo.");
    setSalvando(true);
    const res = await fetch("/api/configuracoes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reservaAtualCentavos: centavos }),
    });
    setSalvando(false);
    if (res.status === 401) return router.push("/entrar");
    if (!res.ok) return setErro("Não deu para salvar. Tente de novo.");
    setAberto(false);
    router.refresh();
  }

  return (
    <section aria-labelledby="reserva-titulo">
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={`Reserva de emergência: ${reserva.pct}% da meta. Editar valor guardado`}
        className="block w-full text-left"
      >
        <span className="flex items-baseline justify-between">
          <span id="reserva-titulo" className="text-[17px] font-bold">Reserva de emergência</span>
          <span className="valor text-[17px] font-bold">{reserva.pct}%</span>
        </span>
        <span className="mt-3 grid grid-cols-10 gap-[6px]" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className={`h-[26px] rounded-[4px] ${i < reserva.blocos ? "bg-cat-transporte" : "bg-vazio"}`} />
          ))}
        </span>
        <span className="mt-3 block text-[14px] text-apagado">
          {texto(reserva)}
          {reserva.atualCentavos === 0 && reserva.metaCentavos > 0 && (
            <span className="ml-1 font-semibold text-texto underline underline-offset-2">informar quanto já tenho</span>
          )}
        </span>
      </button>

      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Reserva de emergência">
        {aberto && (
          <form action={salvar} className="flex flex-col gap-4" noValidate>
            <p className="text-[15px] text-apagado">
              Meta: {mesesReserva} meses de custo fixo
              {reserva.fixoMedioCentavos > 0 && <> (~{reaisInteiros(reserva.fixoMedioCentavos)}/mês) = <strong className="text-texto">{reaisInteiros(reserva.metaCentavos)}</strong></>}.
            </p>
            <div>
              <label htmlFor="reserva-valor" className="mb-1.5 block text-[14px] font-bold">
                Quanto você já tem guardado (R$)
              </label>
              <input
                id="reserva-valor"
                name="valor"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                defaultValue={reserva.atualCentavos ? valor(reserva.atualCentavos) : ""}
                placeholder="0,00"
                className="valor min-h-12 w-full rounded-campo border border-linha bg-campo px-4 text-[20px] font-bold focus:border-texto focus:outline-none"
              />
              <p className="mt-2 text-[13px] text-apagado">Fica guardado cifrado. Os meses da meta mudam em Ajustes.</p>
            </div>
            {erro && <p role="alert" className="text-[14px] font-semibold text-estouro">{erro}</p>}
            <button type="submit" disabled={salvando} className="min-h-[52px] rounded-campo bg-cta text-[17px] font-extrabold text-cta-texto disabled:opacity-60">
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </form>
        )}
      </Dialogo>
    </section>
  );
}
