"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

function assinar(aviso: () => void) {
  window.addEventListener("online", aviso);
  window.addEventListener("offline", aviso);
  return () => {
    window.removeEventListener("online", aviso);
    window.removeEventListener("offline", aviso);
  };
}

/** Ícone de wi-fi cortado. */
export function IconeSemConexao({ tamanho = 56 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8A15 15 0 0 0 10.7 5" />
      <path d="M5 12.5a10 10 0 0 1 3.4-2.2M19 12.5a10 10 0 0 0-2.6-1.8" />
      <path d="M8.5 16a5 5 0 0 1 7 0" />
      <circle cx="12" cy="19.5" r="0.9" fill="currentColor" stroke="none" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

/**
 * Tela "Sem conexão": cobre o app quando o navegador fica offline (nada de salvar pela metade)
 * e some sozinha quando a internet volta, atualizando os dados da tela.
 * Abrir o app já sem internet é tratado pelo service worker (public/sw.js → /offline.html).
 */
export function SemConexao() {
  const router = useRouter();
  const online = useSyncExternalStore(assinar, () => navigator.onLine, () => true);
  const [tentando, setTentando] = useState(false);
  const [ainda, setAinda] = useState(false);
  const [voltou, setVoltou] = useState(false);

  // Só quando a internet VOLTA (evento "online"): atualiza o que estava na tela e mostra a faixa. Nunca ao abrir a página.
  useEffect(() => {
    let id = 0;
    const aoVoltar = () => {
      router.refresh();
      setVoltou(true);
      window.clearTimeout(id);
      id = window.setTimeout(() => setVoltou(false), 2700);
    };
    window.addEventListener("online", aoVoltar);
    return () => {
      window.removeEventListener("online", aoVoltar);
      window.clearTimeout(id);
    };
  }, [router]);

  if (online) {
    if (!voltou) return null;
    return (
      <p role="status" className="faixa-volta fixed inset-x-0 top-0 z-[100] bg-texto px-5 py-3 text-center text-[15px] font-bold text-fundo">
        Conexão de volta
      </p>
    );
  }

  async function tentar() {
    setTentando(true);
    setAinda(false);
    try {
      await fetch(`/manifest.webmanifest?t=${Date.now()}`, { cache: "no-store" });
      window.location.reload();
    } catch {
      setAinda(true);
    } finally {
      setTentando(false);
    }
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sem-conexao-titulo"
      aria-describedby="sem-conexao-texto"
      className="fixed inset-0 z-[100] grid place-items-center bg-fundo px-6 py-10 text-texto"
    >
      <div className="w-full max-w-[420px] text-center">
        <div className="mx-auto grid size-24 place-items-center rounded-full bg-campo">
          <IconeSemConexao />
        </div>
        <h1 id="sem-conexao-titulo" className="num-grande mt-8 text-[40px] min-[760px]:text-[48px]">
          Sem conexão
        </h1>
        <p id="sem-conexao-texto" className="mt-3 text-[16px] leading-relaxed text-apagado">
          Parece que a internet caiu. Seus dados continuam guardados com segurança; quando a conexão voltar, o Sobra atualiza sozinho.
        </p>
        <button
          type="button"
          onClick={() => void tentar()}
          disabled={tentando}
          className="mt-8 min-h-12 w-full rounded-campo bg-texto px-6 text-[16px] font-bold text-fundo disabled:opacity-60 min-[760px]:w-auto"
        >
          {tentando ? "Verificando…" : "Tentar de novo"}
        </button>
        <p role="status" className="mt-4 min-h-5 text-[14px] font-semibold">
          {ainda ? "Ainda sem internet. Confira o Wi-Fi ou os dados móveis." : ""}
        </p>
      </div>
    </div>
  );
}

/** Registra o service worker (só em produção), que mostra /offline.html ao abrir o app sem internet. */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
