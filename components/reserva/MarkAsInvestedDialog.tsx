"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";
import { hojeSP, reais, valor } from "@/lib/format";
import { CORES_RESERVA, detalhePosicao, type Liquidez, type Posicao } from "@/lib/reserva";
import { lerValor } from "./AddContributionSheet";
import { Erro, enviar } from "./campos";
import { NumeroAnimado } from "@/components/NumeroAnimado";

const CAMPO = "min-h-12 w-full rounded-campo border border-linha bg-campo px-4 text-[16px] focus:border-texto focus:outline-none";
const RESGATES: { valor: Exclude<Liquidez, "conta_corrente">; rotulo: string }[] = [
  { valor: "imediata", rotulo: "Na hora" },
  { valor: "d1", rotulo: "D+1" },
  { valor: "d2_mais", rotulo: "D+2 ou mais" },
];

function Titulo({ children }: { children: ReactNode }) {
  return <h3 className="text-[12px] font-extrabold tracking-[0.12em] text-apagado">{children}</h3>;
}

/**
 * Detalhes de uma aplicação (mesmo desenho dos detalhes do gasto): saldo em destaque; à esquerda o que se faz
 * com o dinheiro (marcar como aplicado, atualizar o saldo); à direita os dados (nome, instituição, resgate,
 * cor, extrato). Excluir no pé, com confirmação e só com saldo zero.
 */
export function MarkAsInvestedDialog({ posicao, posicoes, aoFechar }: { posicao: Posicao | null; posicoes: Posicao[]; aoFechar: () => void }) {
  return (
    <Dialogo aberto={posicao !== null} aoFechar={aoFechar} titulo={posicao ? posicao.nome : "Aplicação"} tamanho="largo">
      {posicao && <Conteudo key={`${posicao.id}-${posicao.saldoCentavos}`} p={posicao} posicoes={posicoes} aoFechar={aoFechar} />}
    </Dialogo>
  );
}

function Conteudo({ p, posicoes, aoFechar }: { p: Posicao; posicoes: Posicao[]; aoFechar: () => void }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<null | "aplicar" | "saldo" | "dados" | "excluir">(null);
  const [liquidez, setLiquidez] = useState<Liquidez>(p.liquidez);
  const [cor, setCor] = useState(p.cor.toUpperCase());
  const [extrato, setExtrato] = useState(p.recebeExtrato);
  const [confirmar, setConfirmar] = useState(false);
  const destinos = posicoes.filter((x) => x.status === "aplicado" && x.id !== p.id);
  const aplicado = p.status === "aplicado";
  const coresUsadas = new Set(posicoes.filter((x) => x.id !== p.id).map((x) => x.cor.toUpperCase()));

  async function rodar(qual: NonNullable<typeof ocupado>, fn: () => Promise<string | null>) {
    setErro(null);
    setOcupado(qual);
    const e = await fn();
    setOcupado(null);
    if (e) return setErro(e);
    aoFechar();
    router.refresh();
  }

  function aplicar(form: FormData) {
    return rodar("aplicar", () => enviar(`/api/reserva/posicoes/${p.id}/aplicar`, "POST", { destinoId: Number(form.get("destino")), data: hojeSP() }));
  }
  function ajustar(form: FormData) {
    const saldo = lerValor(String(form.get("saldo") ?? ""), true);
    if (saldo === null) return setErro("Saldo inválido. Ex.: 1.234,56");
    return rodar("saldo", () => enviar(`/api/reserva/posicoes/${p.id}/ajuste`, "POST", { saldoCentavos: saldo, data: hojeSP() }));
  }
  function editar(form: FormData) {
    const nome = String(form.get("nome") ?? "").trim();
    if (!nome) return setErro("O nome não pode ficar vazio.");
    const corpo: Record<string, unknown> = { nome, instituicao: String(form.get("instituicao") ?? "").trim() || null };
    if (aplicado) Object.assign(corpo, { liquidez, cor, recebeExtrato: extrato });
    return rodar("dados", () => enviar(`/api/reserva/posicoes/${p.id}`, "PATCH", corpo));
  }

  return (
    <div>
      {/* Cabeçalho: de onde é e quanto tem */}
      <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] text-apagado">
        {aplicado ? (
          <span aria-hidden="true" className="size-3 rounded-[2px]" style={{ background: cor }} />
        ) : (
          <span aria-hidden="true" className="size-3 rounded-[2px] border-2 border-tracejado" />
        )}
        <span>{aplicado ? detalhePosicao({ ...p, liquidez }) : `${detalhePosicao(p)} · a aplicar`}</span>
        {p.recebeExtrato && <span className="rounded-[4px] border border-apagado px-1.5 py-0.5 text-[11px] font-extrabold tracking-[0.1em]">RECEBE O EXTRATO</span>}
      </div>
      <p className="mt-3 text-[13px] text-apagado">Saldo de hoje</p>
      <p className="num-grande text-[44px] leading-none min-[760px]:text-[56px]">
        <NumeroAnimado valor={p.saldoCentavos} formato="reais" duracao={700} />
      </p>

      <div className="mt-6 grid grid-cols-1 gap-x-10 gap-y-8 border-t border-linha pt-6 min-[760px]:grid-cols-2">
        {/* Esquerda: o que fazer com o dinheiro */}
        <div className="flex min-w-0 flex-col gap-6">
          {!aplicado && (
            <section aria-labelledby="aplicar-titulo" className="rounded-painel bg-campo p-4">
              <h3 id="aplicar-titulo" className="text-[16px] font-bold">Marcar como aplicado</h3>
              <p className="mt-1 text-[13px] text-apagado">Já colocou esse dinheiro para render? O saldo todo vai para a aplicação escolhida.</p>
              {destinos.length ? (
                <form action={aplicar} className="mt-3 flex flex-col gap-3">
                  <label htmlFor="aplicar-destino" className="text-[13px] font-bold">
                    Para qual aplicação foi?
                  </label>
                  <select id="aplicar-destino" name="destino" className={`${CAMPO} bg-fundo`}>
                    {destinos.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                  </select>
                  <button type="submit" disabled={ocupado !== null} className="min-h-12 rounded-campo bg-cta font-extrabold text-cta-texto disabled:opacity-60">
                    {ocupado === "aplicar" ? "Aplicando…" : "Marcar como aplicado"}
                  </button>
                </form>
              ) : (
                <p className="mt-3 text-[14px]">Cadastre antes a aplicação de destino (Registrar aporte → Nova aplicação…).</p>
              )}
            </section>
          )}

          <section aria-labelledby="saldo-titulo">
            <Titulo>
              <span id="saldo-titulo">ATUALIZAR SALDO</span>
            </Titulo>
            <p className="mt-1.5 text-[13px] text-apagado">Rendeu ou mudou? Escreva quanto tem hoje.</p>
            <form action={ajustar} className="mt-3 flex gap-2">
              <label htmlFor="posicao-saldo" className="sr-only">
                Saldo de hoje (R$)
              </label>
              <div className="flex min-h-12 min-w-0 flex-1 items-center rounded-campo border border-linha bg-campo px-3 focus-within:border-texto">
                <span aria-hidden="true" className="text-[15px] text-apagado">R$</span>
                <input id="posicao-saldo" name="saldo" inputMode="decimal" autoComplete="off" defaultValue={valor(p.saldoCentavos)} className="valor min-w-0 flex-1 bg-transparent px-2 text-[17px] font-bold outline-none" />
              </div>
              <button type="submit" disabled={ocupado !== null} className="min-h-12 shrink-0 rounded-campo bg-texto px-5 font-bold text-fundo disabled:opacity-60">
                {ocupado === "saldo" ? "…" : "Atualizar"}
              </button>
            </form>
          </section>
        </div>

        {/* Direita: os dados da aplicação */}
        <form action={editar} aria-labelledby="dados-titulo" className="flex min-w-0 flex-col gap-4">
          <Titulo>
            <span id="dados-titulo">DADOS DA APLICAÇÃO</span>
          </Titulo>
          <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2">
            <div>
              <label htmlFor="posicao-nome" className="mb-1 block text-[13px] font-bold">Nome</label>
              <input id="posicao-nome" name="nome" maxLength={60} defaultValue={p.nome} className={CAMPO} />
            </div>
            <div>
              <label htmlFor="posicao-instituicao" className="mb-1 block text-[13px] font-bold">Instituição</label>
              <input id="posicao-instituicao" name="instituicao" maxLength={60} defaultValue={p.instituicao ?? ""} placeholder="Ex.: Nubank" className={CAMPO} />
            </div>
          </div>

          {aplicado && (
            <>
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-bold">Resgate</legend>
                <div className="flex flex-wrap gap-2">
                  {RESGATES.map((r) => (
                    <label key={r.valor} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-[14px] font-bold ${liquidez === r.valor ? "border-texto bg-texto text-fundo" : "border-linha hover:border-texto hover:bg-campo"}`}>
                      <input type="radio" name="liquidez" value={r.valor} checked={liquidez === r.valor} onChange={() => setLiquidez(r.valor)} className="sr-only" />
                      {r.rotulo}
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-1.5 text-[13px] font-bold">Cor</legend>
                <div className="flex flex-wrap gap-2">
                  {CORES_RESERVA.map((c) => {
                    const usada = coresUsadas.has(c);
                    return (
                      <label key={c} title={usada ? "Já usada em outra aplicação" : undefined} className={`grid size-9 cursor-pointer place-items-center rounded-full border-2 ${cor === c ? "border-texto" : "border-transparent hover:border-linha"} ${usada ? "opacity-40" : ""}`}>
                        <input type="radio" name="cor" value={c} checked={cor === c} onChange={() => setCor(c)} aria-label={`Cor ${c}${usada ? " (já usada)" : ""}`} className="sr-only" />
                        <span aria-hidden="true" className="size-6 rounded-full" style={{ background: c }} />
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-campo border border-linha p-3">
                <span>
                  <span className="block text-[15px] font-bold">Recebe o extrato</span>
                  <span className="block text-[13px] text-apagado">Aplicação/caixinha da conta soma e resgate subtrai sozinhos. Só uma aplicação recebe.</span>
                </span>
                <input type="checkbox" role="switch" checked={extrato} onChange={() => setExtrato((v) => !v)} aria-label="Recebe o extrato" className="peer sr-only" />
                <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-texto ${extrato ? "bg-texto" : "bg-linha"}`}>
                  <span className={`absolute top-1 size-5 rounded-full bg-fundo transition-transform ${extrato ? "translate-x-6" : "translate-x-1"}`} />
                </span>
              </label>
            </>
          )}

          <button type="submit" disabled={ocupado !== null} className="min-h-12 rounded-campo border-[1.5px] border-texto font-bold hover:bg-campo disabled:opacity-60">
            {ocupado === "dados" ? "Salvando…" : "Salvar dados"}
          </button>
        </form>
      </div>

      <Erro texto={erro} />

      {/* Pé: excluir, com confirmação (com saldo, avisa quanto sai da reserva) */}
      <div className="mt-8 border-t border-linha pt-5">
        {!confirmar ? (
          <button type="button" onClick={() => setConfirmar(true)} className="min-h-11 rounded-campo border-[1.5px] border-estouro px-5 font-bold text-estouro hover:bg-estouro/10">
            Excluir aplicação
          </button>
        ) : (
          <div
            role="alertdialog"
            aria-labelledby="excluir-aviso"
            // Ao aparecer, rola a janela até o aviso (ele fica no pé, abaixo da dobra)
            ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
            className="rounded-painel border-[1.5px] border-estouro p-4"
          >
            <p id="excluir-aviso" className="text-[15px]">
              {p.saldoCentavos !== 0 ? (
                <>
                  Excluir <strong>{p.nome}</strong>? O saldo de <strong className="valor">{reais(p.saldoCentavos)}</strong> sai da reserva
                  {aplicado ? "" : " (se já aplicou, use “Marcar como aplicado”)"}.
                </>
              ) : (
                <>
                  Excluir <strong>{p.nome}</strong>? O histórico de aportes dela some junto.
                </>
              )}
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void rodar("excluir", () => enviar(`/api/reserva/posicoes/${p.id}${p.saldoCentavos !== 0 ? "?mesmoComSaldo=1" : ""}`, "DELETE"))}
                disabled={ocupado !== null}
                className="min-h-11 rounded-campo bg-estouro px-5 font-bold text-white disabled:opacity-60"
              >
                {ocupado === "excluir" ? "Excluindo…" : "Excluir de vez"}
              </button>
              <button type="button" onClick={() => setConfirmar(false)} className="min-h-11 px-4 font-semibold text-apagado hover:text-texto">
                Manter
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
