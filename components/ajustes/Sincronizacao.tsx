"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { EstadoSync } from "@/lib/sync";
import { gastosNovos, textoBancos, textoSync } from "@/lib/sync-texto";

/**
 * Painel "Sincronização" (Parte 6): última vez que os gastos entraram sozinhos, avisos do Meu Pluggy
 * e o botão "Sincronizar agora" (o cron roda todo dia; o botão é para não esperar).
 */
export function Sincronizacao({ estado, hoje }: { estado: EstadoSync; hoje: string }) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [resposta, setResposta] = useState<string | null>(null);
  const { linha, aviso } = textoSync(estado, hoje);
  const bancos = textoBancos(estado.bancos);

  function sincronizarAgora() {
    setResposta(null);
    startTransition(async () => {
      const res = await fetch("/api/sync", { method: "POST" }).catch(() => null);
      const json = (await res?.json().catch(() => null)) as { situacao?: string; inseridas?: number; duplicados?: number } | null;
      if (!res?.ok || !json) setResposta("Não deu para sincronizar. Tente de novo.");
      else if (json.situacao === "ok")
        setResposta(
          `Pronto: ${gastosNovos(json.inseridas ?? 0)}.${json.duplicados ? ` ⚠ ${json.duplicados === 1 ? "1 possível duplicado" : `${json.duplicados} possíveis duplicados`} para conferir em Gastos.` : ""}`,
        );
      else setResposta(null); // reconectar/erro: o aviso abaixo explica
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="sincronizacao" className="mt-8">
      <h2 id="sincronizacao" className="border-b-[1.5px] border-texto pb-2 text-[12px] font-extrabold tracking-[0.08em]">
        SINCRONIZAÇÃO AUTOMÁTICA
      </h2>
      <p className="py-3 text-[14px]" data-testid="sync-linha">
        {linha}
      </p>
      {bancos && (
        <p className="-mt-1 pb-3 text-[14px] text-apagado" data-testid="sync-bancos">
          Bancos: {bancos}
        </p>
      )}
      {aviso && (
        <p role="alert" className={`mb-3 text-[14px] font-semibold ${aviso.tom === "erro" ? "text-estouro" : ""}`}>
          {aviso.texto}
        </p>
      )}
      {estado.configurada && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={sincronizarAgora}
            disabled={pendente}
            className="min-h-11 rounded-campo border-[1.5px] border-texto px-5 text-[15px] font-semibold disabled:opacity-60"
          >
            {pendente ? "Sincronizando…" : "Sincronizar agora"}
          </button>
          <p aria-live="polite" className="text-[14px] text-apagado">
            {resposta}
          </p>
        </div>
      )}
    </section>
  );
}
