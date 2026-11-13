"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialogo } from "@/components/gastos/Dialogo";
import { valor } from "@/lib/format";
import { LIQUIDEZ, detalhePosicao, type Posicao } from "@/lib/reserva";
import { lerValor } from "./AddContributionSheet";
import { MarkAsInvestedDialog } from "./MarkAsInvestedDialog";
import { cascata } from "@/components/cascata";
import { BOTAO_CTA, CAMPO, Erro, OPCOES_LIQUIDEZ, Rotulo, enviar } from "./campos";

/** Quadradinho da aplicação: cor própria; "a aplicar" é só contorno, sem cor (ainda não rende). */
function Quadradinho({ p, tamanho = "size-3" }: { p: Posicao; tamanho?: string }) {
  return p.status === "a_aplicar" ? (
    <span aria-hidden="true" className={`${tamanho} shrink-0 rounded-[2px] border-2 border-tracejado`} />
  ) : (
    <span aria-hidden="true" className={`${tamanho} shrink-0 rounded-[2px]`} style={{ background: p.cor }} />
  );
}

const nomeNaLista = (p: Posicao) => (p.status === "a_aplicar" ? `${p.nome} — a aplicar` : p.nome);

function BotaoAcoes({ p, aoAbrir }: { p: Posicao; aoAbrir: () => void }) {
  return (
    <button type="button" onClick={aoAbrir} aria-label={`Ações de ${p.nome}`} title="Ações" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-campo text-[20px] font-bold text-apagado hover:bg-campo hover:text-texto">
      …
    </button>
  );
}

/** Celular: lista. Computador: barra segmentada da composição + tabela (Onde está · Resgate · Valor). */
export function PositionsList({ posicoes }: { posicoes: Posicao[] }) {
  const [aberta, setAberta] = useState<Posicao | null>(null);
  const [nova, setNova] = useState(false);
  const total = posicoes.reduce((s, p) => s + Math.max(0, p.saldoCentavos), 0);

  if (!posicoes.length) {
    return (
      <section aria-labelledby="onde-esta" className="mt-2">
        <h2 id="onde-esta" className="border-b-2 border-texto pb-2 text-[12px] font-extrabold tracking-[0.12em]">ONDE ESTÁ</h2>
        <p className="py-5 text-[15px] text-apagado">Nenhuma aplicação cadastrada</p>
        <button type="button" onClick={() => setNova(true)} className={`${BOTAO_CTA} w-full min-[760px]:w-auto`}>
          Adicionar onde está o dinheiro
        </button>
        <NovaPosicao aberto={nova} aoFechar={() => setNova(false)} />
      </section>
    );
  }

  return (
    <section aria-labelledby="onde-esta">
      {/* Barra segmentada (computador) */}
      {total > 0 && (
        <div className="mb-4 hidden h-[22px] gap-[3px] min-[760px]:flex" aria-hidden="true">
          {posicoes
            .filter((p) => p.saldoCentavos > 0)
            .map((p, i, todas) => (
              <span
                key={p.id}
                className={`cascata-x h-full rounded-[3px] transition-[flex-grow] duration-700 ease-[cubic-bezier(.2,.7,.2,1)] ${p.status === "a_aplicar" ? "border-2 border-dashed border-tracejado" : ""}`}
                style={{ flexGrow: p.saldoCentavos, flexBasis: 0, background: p.status === "a_aplicar" ? undefined : p.cor, ...cascata(i, todas.length, 400) }}
              />
            ))}
        </div>
      )}

      {/* Celular: lista */}
      <div className="min-[760px]:hidden">
        <h2 id="onde-esta" className="flex justify-between border-b-2 border-texto pb-2 text-[12px] font-extrabold tracking-[0.12em]">
          <span>ONDE ESTÁ</span>
          <span>R$</span>
        </h2>
        <ul>
          {posicoes.map((p) => (
            <li key={p.id} className="border-b border-linha">
              {/* A linha inteira abre as ações (marcar como aplicado, saldo, editar) */}
              <button type="button" onClick={() => setAberta(p)} className="flex w-full items-center gap-3 py-3.5 text-left active:bg-campo">
                <Quadradinho p={p} tamanho="size-3.5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] leading-snug font-semibold">{nomeNaLista(p)}</span>
                  <span className="block truncate text-[14px] text-apagado">{detalhePosicao(p)}</span>
                </span>
                <span className="valor text-[17px] font-bold">{valor(p.saldoCentavos)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Computador: tabela */}
      <table className="hidden w-full text-[15px] min-[760px]:table">
        <caption className="sr-only">Onde está a reserva</caption>
        <thead>
          <tr className="border-b-2 border-texto text-left text-[11px] font-extrabold tracking-[0.12em]">
            <th scope="col" className="pb-2">ONDE ESTÁ</th>
            <th scope="col" className="pb-2">RESGATE</th>
            <th scope="col" className="pb-2 text-right">VALOR (R$)</th>
            <th scope="col" className="w-11 pb-2"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          {posicoes.map((p) => (
            <tr key={p.id} className="border-b border-linha">
              <td className="py-1">
                <button type="button" onClick={() => setAberta(p)} className="flex min-h-11 items-center gap-2.5 text-left font-semibold hover:underline hover:underline-offset-4">
                  <Quadradinho p={p} />
                  {nomeNaLista(p)}
                  {p.instituicao && p.status === "aplicado" && ` (${p.instituicao})`}
                </button>
              </td>
              <td className="text-apagado">{LIQUIDEZ[p.liquidez].resgate}</td>
              <td className="valor text-right font-bold">{valor(p.saldoCentavos)}</td>
              <td className="text-right">
                <BotaoAcoes p={p} aoAbrir={() => setAberta(p)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <button type="button" onClick={() => setNova(true)} className="mt-2 inline-flex min-h-11 items-center text-[14px] font-semibold underline underline-offset-4">
        + Adicionar aplicação
      </button>

      <MarkAsInvestedDialog posicao={aberta} posicoes={posicoes} aoFechar={() => setAberta(null)} />
      <NovaPosicao aberto={nova} aoFechar={() => setNova(false)} />
    </section>
  );
}

/** Cadastrar onde está o dinheiro: aplicado (com resgate) ou "a aplicar" (parado na conta corrente). */
function NovaPosicao({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState<"aplicado" | "a_aplicar">("aplicado");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(form: FormData) {
    setErro(null);
    const nome = String(form.get("nome") ?? "").trim();
    if (!nome) return setErro("Dê um nome. Ex.: Caixinha, Tesouro Selic, Dinheiro na conta");
    const saldo = lerValor(String(form.get("saldo") ?? ""), true);
    if (saldo === null) return setErro("Saldo inválido. Ex.: 1.234,56");
    setSalvando(true);
    const instituicao = String(form.get("instituicao") ?? "").trim() || (status === "a_aplicar" ? "Conta corrente" : null);
    const e = await enviar("/api/reserva/posicoes", "POST", {
      nome,
      instituicao,
      liquidez: status === "a_aplicar" ? "conta_corrente" : form.get("liquidez"),
      status,
      saldoCentavos: saldo,
    });
    setSalvando(false);
    if (e) return setErro(e);
    aoFechar();
    router.refresh();
  }

  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} titulo="Onde está o dinheiro">
      {aberto && (
        <form action={salvar} className="flex flex-col gap-4" noValidate>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[14px] font-bold">Situação</legend>
            {(
              [
                ["aplicado", "Aplicado", "rendendo (caixinha, Tesouro, CDB…)"],
                ["a_aplicar", "A aplicar", "parado na conta corrente, ainda sem destino"],
              ] as const
            ).map(([v, titulo, sub]) => (
              <label key={v} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-campo border px-4 py-2 ${status === v ? "border-texto bg-campo" : "border-linha hover:bg-campo"}`}>
                <input type="radio" name="status" value={v} checked={status === v} onChange={() => setStatus(v)} className="size-4 accent-[var(--fg)]" />
                <span className="text-[15px]">
                  <strong>{titulo}</strong> <span className="text-apagado">· {sub}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div>
            <Rotulo htmlFor="nova-nome">Nome</Rotulo>
            <input id="nova-nome" name="nome" maxLength={60} autoFocus placeholder={status === "a_aplicar" ? "Ex.: Dinheiro na conta" : "Ex.: Caixinha"} className={CAMPO} />
          </div>
          <div>
            <Rotulo htmlFor="nova-instituicao">Instituição (opcional)</Rotulo>
            <input id="nova-instituicao" name="instituicao" maxLength={60} placeholder={status === "a_aplicar" ? "Conta corrente" : "Ex.: Nubank"} className={CAMPO} />
          </div>
          {status === "aplicado" && (
            <div>
              <Rotulo htmlFor="nova-liquidez">Resgate</Rotulo>
              <select id="nova-liquidez" name="liquidez" defaultValue="imediata" className={CAMPO}>
                {OPCOES_LIQUIDEZ.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.rotulo}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <Rotulo htmlFor="nova-saldo">Saldo hoje (R$)</Rotulo>
            <input id="nova-saldo" name="saldo" inputMode="decimal" autoComplete="off" placeholder="0,00" className={`valor ${CAMPO} font-bold`} />
          </div>
          <Erro texto={erro} />
          <button type="submit" disabled={salvando} className={BOTAO_CTA}>
            {salvando ? "Salvando…" : "Adicionar"}
          </button>
        </form>
      )}
    </Dialogo>
  );
}
