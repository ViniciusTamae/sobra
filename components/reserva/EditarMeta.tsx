"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import { valor } from "@/lib/format";
import { reaisTruncados } from "@/lib/reserva";
import { lerValor } from "./AddContributionSheet";

async function salvar(corpo: object): Promise<boolean> {
  const res = await fetch("/api/configuracoes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  return Boolean(res?.ok);
}

/**
 * "Editar meta" da tela Reserva. Dois jeitos:
 * - escrever a meta em reais (vale no app todo: Mês, Reserva, projeção);
 * - automático: meses × custo fixo médio (o seletor − N + também define quantos blocos a tela mostra).
 * Mudanças aparecem na hora (otimista); o servidor confirma no refresh.
 */
export function EditarMeta({
  metaCentavos,
  metaCalculadaCentavos,
  metaDigitada,
  meses,
  variante,
}: {
  metaCentavos: number;
  metaCalculadaCentavos: number;
  metaDigitada: boolean;
  meses: number;
  variante: "botao" | "link";
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [pendente, startTransition] = useTransition();
  const [mesesLocal, setMesesLocal] = useState(meses);
  const [digitadaLocal, setDigitadaLocal] = useState<number | null>(metaDigitada ? metaCentavos : null);
  const [texto, setTexto] = useState(metaDigitada ? valor(metaCentavos) : "");
  const [erro, setErro] = useState<string | null>(null);
  const fixoMedio = meses > 0 ? Math.round(metaCalculadaCentavos / meses) : 0;
  const calculada = fixoMedio * mesesLocal;
  const meta = digitadaLocal ?? calculada;

  function gravar(corpo: object, desfazer: () => void) {
    setErro(null);
    startTransition(async () => {
      if (!(await salvar(corpo))) {
        desfazer();
        setErro("Não deu para salvar. Tente de novo.");
        return;
      }
      router.refresh();
    });
  }

  function mudarMeses(n: number) {
    const novo = Math.min(24, Math.max(1, n));
    const antes = mesesLocal;
    setMesesLocal(novo);
    gravar({ mesesReserva: novo }, () => setMesesLocal(antes));
  }

  function salvarMeta(form: FormData) {
    const c = lerValor(String(form.get("meta") ?? ""));
    if (c === null || c < 100) return setErro("Escreva a meta em reais. Ex.: 22.700");
    const antes = digitadaLocal;
    setDigitadaLocal(c);
    setTexto(valor(c));
    gravar({ metaReservaCentavos: c }, () => setDigitadaLocal(antes));
  }

  function usarAutomatico() {
    const antes = digitadaLocal;
    setDigitadaLocal(null);
    setTexto("");
    gravar({ metaReservaCentavos: null }, () => setDigitadaLocal(antes));
  }

  return (
    <>
      {variante === "botao" ? (
        <button type="button" onClick={() => setAberto(true)} className="inline-flex min-h-11 items-center rounded-campo border border-texto px-5 text-[15px] font-bold hover:bg-campo">
          Editar meta
        </button>
      ) : (
        <button type="button" onClick={() => setAberto(true)} className="inline-flex min-h-11 items-center text-[16px] font-bold underline underline-offset-4">
          Editar meta
        </button>
      )}

      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Meta da reserva">
        {aberto && (
          <section aria-labelledby="meta" className="flex flex-col gap-6">
            <div className="rounded-painel bg-campo p-5">
              <h3 id="meta" className="text-[14px] text-apagado">Meta da reserva de emergência</h3>
              <p className="num-grande mt-1 text-[48px] leading-none" aria-live="polite">
                <NumeroAnimado valor={meta} formato="reaisTruncados" duracao={500} de={meta} />
              </p>
              <p className="mt-2 text-[14px] text-apagado">
                {digitadaLocal !== null
                  ? `Valor escolhido por você${calculada > 0 ? ` · pelo custo fixo seria ${reaisTruncados(calculada)}` : ""}`
                  : fixoMedio > 0
                    ? `${mesesLocal} ${mesesLocal === 1 ? "mês" : "meses"} × custo fixo de ~${reaisTruncados(fixoMedio)}`
                    : "Sem gastos fixos ainda: escreva a meta abaixo ou marque categorias como fixo."}
              </p>
            </div>

            {/* Escrever a meta */}
            <form action={salvarMeta} className="flex flex-col gap-2">
              <label htmlFor="meta-valor" className="text-[15px] font-bold">
                Quanto quer ter guardado?
              </label>
              <div className="flex gap-2">
                <div className="flex min-h-12 min-w-0 flex-1 items-center rounded-campo border border-linha bg-campo px-3 focus-within:border-texto">
                  <span aria-hidden="true" className="text-[15px] text-apagado">R$</span>
                  <input
                    id="meta-valor"
                    name="meta"
                    inputMode="decimal"
                    autoComplete="off"
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    placeholder={calculada > 0 ? valor(calculada) : "Ex.: 22.700"}
                    className="valor min-w-0 flex-1 bg-transparent px-2 text-[17px] font-bold outline-none placeholder:font-normal placeholder:text-apagado"
                  />
                </div>
                <button type="submit" disabled={pendente} className="min-h-12 shrink-0 rounded-campo bg-texto px-5 font-bold text-fundo disabled:opacity-60">
                  Salvar meta
                </button>
              </div>
              {digitadaLocal !== null && (
                <button type="button" onClick={usarAutomatico} disabled={pendente} className="self-start min-h-11 text-[14px] font-semibold underline underline-offset-4">
                  Usar o cálculo automático{calculada > 0 ? ` (${reaisTruncados(calculada)})` : ""}
                </button>
              )}
            </form>

            {/* Meses: blocos da tela e, no automático, a meta */}
            <div className="border-t border-linha pt-5">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <span className="text-[15px] font-bold">Meses de custo fixo</span>
                <div className="inline-flex items-center rounded-campo border border-linha bg-fundo" role="group" aria-label="Meses de reserva">
                  <button type="button" onClick={() => mudarMeses(mesesLocal - 1)} disabled={mesesLocal <= 1} aria-label="Menos um mês" className="grid size-11 place-items-center rounded-campo text-[20px] font-bold hover:bg-campo disabled:opacity-40 disabled:hover:bg-transparent">
                    −
                  </button>
                  <span className="valor w-8 text-center text-[17px] font-bold" aria-live="polite">
                    {mesesLocal}
                  </span>
                  <button type="button" onClick={() => mudarMeses(mesesLocal + 1)} disabled={mesesLocal >= 24} aria-label="Mais um mês" className="grid size-11 place-items-center rounded-campo text-[20px] font-bold hover:bg-campo disabled:opacity-40 disabled:hover:bg-transparent">
                    +
                  </button>
                </div>
              </div>
              <p className="mt-2 text-[13px] text-apagado">
                Quantos blocos a tela mostra{digitadaLocal === null ? " e quantos meses de custo fixo a meta cobre" : ""}.
              </p>
            </div>

            {pendente && <p className="-mt-3 text-[12px] text-apagado">salvando…</p>}
            {erro && (
              <p role="alert" className="text-[14px] font-semibold text-estouro">
                {erro}
              </p>
            )}

            <p className="border-t border-linha pt-4 text-[13px] text-apagado">
              O custo fixo é a média dos gastos fixos dos últimos 3 meses. Para mudar o que conta como fixo, use{" "}
              <Link href="/ajustes" className="font-semibold text-texto underline underline-offset-2">
                Ajustes → Categorias
              </Link>
              .
            </p>
          </section>
        )}
      </Dialogo>
    </>
  );
}
