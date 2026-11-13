"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

type Chip = { valor: string; nome: string; cor: string | null };

/** Fora do componente para sobreviver a uma recriação durante a navegação. */
let alvoPendente: { pathname: string; qs: string } | null = null;

/** Busca (com pausa de 300 ms) e chips de categoria. Tudo vai para a URL: ?busca=&categoria= */
export function FiltrosGastos({ chips, categoria: categoriaUrl, busca }: { chips: Chip[]; categoria?: string; busca?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [texto, setTexto] = useState(busca ?? "");
  const [, startTransition] = useTransition();
  const paramsAtuais = useRef(params.toString());
  useEffect(() => {
    paramsAtuais.current = params.toString();
  }, [params]);
  // Chip ativo muda na hora do clique; quando a URL confirma (ou muda por outro motivo), segue a URL.
  const [categoria, setCategoria] = useState(categoriaUrl);
  const [categoriaAnterior, setCategoriaAnterior] = useState(categoriaUrl);
  if (categoriaAnterior !== categoriaUrl) {
    setCategoriaAnterior(categoriaUrl);
    setCategoria(categoriaUrl);
  }

  function ir(mudar: (p: URLSearchParams) => void) {
    // Parte do último filtro pedido, não da URL atual: a URL só muda quando a navegação termina
    // (e o componente pode ser recriado nesse meio-tempo). Sem isso, clicar num chip e digitar
    // logo em seguida desfazia o clique.
    // E da URL mais recente (ref), não da foto que um temporizador antigo guardou.
    const base = alvoPendente?.pathname === pathname ? alvoPendente.qs : paramsAtuais.current;
    const p = new URLSearchParams(base);
    mudar(p);
    alvoPendente = { pathname, qs: p.toString() };
    startTransition(() => router.replace(`${pathname}?${p.toString()}`, { scroll: false }));
  }

  // Quando a URL alcança o pedido, não há mais nada pendente.
  useEffect(() => {
    if (alvoPendente?.pathname === pathname && alvoPendente.qs === params.toString()) alvoPendente = null;
  }, [params, pathname]);

  useEffect(() => {
    // Só mexe na URL se a busca digitada for diferente da que já está nela. (Antes: "pular a primeira
    // execução" — falhava quando o React roda o efeito duas vezes, e a atualização atrasada desfazia
    // um clique em outro filtro feito logo depois de abrir a página.)
    const desejada = texto.trim();
    const t = setTimeout(() => {
      const atual = new URLSearchParams(alvoPendente?.pathname === pathname ? alvoPendente.qs : paramsAtuais.current).get("busca") ?? "";
      if (desejada === atual) return;
      ir((p) => (desejada ? p.set("busca", desejada) : p.delete("busca")));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  return (
    <div className="flex flex-col gap-3 min-[1000px]:flex-row min-[1000px]:items-center">
      <label className="relative block min-[1000px]:w-[320px] min-[1000px]:shrink-0">
        <span className="sr-only">Buscar gasto</span>
        <svg className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-apagado" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Buscar por descrição"
          className="min-h-11 w-full rounded-campo bg-campo pr-4 pl-11 text-[16px] placeholder:text-apagado/80 focus:outline-2 focus:outline-texto"
        />
      </label>

      <div role="group" aria-label="Filtrar por categoria" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 min-[760px]:mx-0 min-[760px]:flex-wrap min-[760px]:px-0">
        {[{ valor: "", nome: "Todos", cor: null }, ...chips].map((c) => {
          const ativo = (categoria ?? "") === c.valor;
          return (
            <button
              key={c.valor || "todos"}
              type="button"
              aria-pressed={ativo}
              onClick={() => {
                setCategoria(c.valor || undefined);
                ir((p) => (c.valor ? p.set("categoria", c.valor) : p.delete("categoria")));
              }}
              className={`inline-flex min-h-11 shrink-0 min-[1000px]:min-h-9 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold whitespace-nowrap ${
                ativo ? "border-texto bg-texto text-fundo" : "border-linha hover:border-texto hover:bg-campo"
              }`}
            >
              {c.valor && c.valor !== "sem" && c.cor && <span className="size-2 rounded-[2px]" style={{ background: c.cor }} aria-hidden="true" />}
              {c.nome}
            </button>
          );
        })}
      </div>
    </div>
  );
}
