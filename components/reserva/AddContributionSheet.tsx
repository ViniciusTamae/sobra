"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";
import { hojeSP } from "@/lib/format";
import { paraCentavos } from "@/lib/parse/normalize";
import type { Posicao } from "@/lib/reserva";
import { BOTAO_CONTORNO, BOTAO_CTA, CAMPO, Erro, OPCOES_LIQUIDEZ, Rotulo, enviar } from "./campos";

const NOVA = "nova";

/** Lê "1.234,56" em centavos positivos; null se inválido. */
export function lerValor(bruto: string, aceitaZero = false): number | null {
  try {
    const c = paraCentavos(bruto || "");
    return c > 0 || (aceitaZero && c === 0) ? c : null;
  } catch {
    return null;
  }
}

/**
 * "Registrar aporte": folha de baixo no celular, modal de 440 px no computador (o Dialogo do app faz os dois).
 * `variante`: botão do cabeçalho (computador) ou fixo acima da barra de baixo (celular).
 */
export function AddContributionSheet({ posicoes, variante }: { posicoes: Posicao[]; variante: "topo" | "fixo" }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [onde, setOnde] = useState<string>("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function abrir() {
    const padrao = posicoes.find((p) => p.status === "aplicado") ?? posicoes[0];
    setOnde(padrao ? String(padrao.id) : NOVA);
    setErro(null);
    setAberto(true);
  }

  async function salvar(form: FormData) {
    setErro(null);
    const valor = lerValor(String(form.get("valor") ?? ""));
    if (valor === null) return setErro("Informe um valor maior que zero. Ex.: 100,00");
    const data = String(form.get("data") ?? "") || hojeSP();
    setSalvando(true);
    let posicaoId = Number(onde);
    if (onde === NOVA) {
      const nome = String(form.get("nome") ?? "").trim();
      if (!nome) {
        setSalvando(false);
        return setErro("Dê um nome para a aplicação nova.");
      }
      const res = await fetch("/api/reserva/posicoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, instituicao: String(form.get("instituicao") ?? "").trim() || null, liquidez: form.get("liquidez"), status: "aplicado", saldoCentavos: 0 }),
      }).catch(() => null);
      if (!res?.ok) {
        setSalvando(false);
        return setErro("Não deu para criar a aplicação. Tente de novo.");
      }
      posicaoId = ((await res.json()) as { id: number }).id;
    }
    const e = await enviar("/api/reserva/aportes", "POST", { posicaoId, valorCentavos: valor, data });
    setSalvando(false);
    if (e) return setErro(e);
    setAberto(false);
    router.refresh();
  }

  const escolhida = posicoes.find((p) => String(p.id) === onde);

  return (
    <>
      {variante === "topo" ? (
        <button type="button" onClick={abrir} className="inline-flex min-h-11 items-center rounded-campo bg-cta px-5 text-[15px] font-bold text-cta-texto hover:brightness-110">
          Registrar aporte
        </button>
      ) : (
        <div data-fixo-embaixo className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 bg-fundo px-5 pt-2 pb-3 min-[760px]:hidden">
          <button type="button" onClick={abrir} className="flex min-h-[54px] w-full items-center justify-center rounded-campo bg-cta text-[18px] font-extrabold text-cta-texto">
            Registrar aporte
          </button>
        </div>
      )}

      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Registrar aporte">
        {aberto && (
          <form action={salvar} className="flex flex-col gap-4" noValidate>
            <div>
              <Rotulo htmlFor="aporte-valor">Valor (R$)</Rotulo>
              <input id="aporte-valor" name="valor" inputMode="decimal" autoComplete="off" autoFocus placeholder="0,00" className={`valor ${CAMPO} text-[20px] font-bold`} />
            </div>
            <div>
              <Rotulo htmlFor="aporte-onde">Onde</Rotulo>
              <select id="aporte-onde" value={onde} onChange={(e) => setOnde(e.target.value)} className={CAMPO}>
                {posicoes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                    {p.status === "a_aplicar" ? " — a aplicar" : ""}
                  </option>
                ))}
                <option value={NOVA}>Nova aplicação…</option>
              </select>
              {escolhida?.recebeExtrato && (
                <p className="mt-2 text-[13px] text-apagado">
                  As aplicações que aparecem no extrato da conta já entram sozinhas aqui. Registre só o que não passa pelo extrato.
                </p>
              )}
            </div>
            {onde === NOVA && (
              <div className="flex flex-col gap-4 rounded-campo border border-linha p-4">
                <div>
                  <Rotulo htmlFor="aporte-nome">Nome da aplicação</Rotulo>
                  <input id="aporte-nome" name="nome" maxLength={60} placeholder="Ex.: Caixinha, Tesouro Selic" className={CAMPO} />
                </div>
                <div>
                  <Rotulo htmlFor="aporte-instituicao">Instituição (opcional)</Rotulo>
                  <input id="aporte-instituicao" name="instituicao" maxLength={60} placeholder="Ex.: Nubank" className={CAMPO} />
                </div>
                <div>
                  <Rotulo htmlFor="aporte-liquidez">Resgate</Rotulo>
                  <select id="aporte-liquidez" name="liquidez" defaultValue="imediata" className={CAMPO}>
                    {OPCOES_LIQUIDEZ.map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.rotulo}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            <div>
              <Rotulo htmlFor="aporte-data">Data</Rotulo>
              <input id="aporte-data" name="data" type="date" defaultValue={hojeSP()} className={CAMPO} />
            </div>
            <Erro texto={erro} />
            <div className="flex flex-col gap-3 min-[760px]:flex-row-reverse">
              <button type="submit" disabled={salvando} className={`${BOTAO_CTA} flex-1`}>
                {salvando ? "Salvando…" : "Salvar aporte"}
              </button>
              <button type="button" onClick={() => setAberto(false)} className={`${BOTAO_CONTORNO} flex-1`}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </Dialogo>
    </>
  );
}
