"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { nomeMes } from "@/lib/format";

/** Seletor de mês: "Outubro 2026 ▾" (computador) / "outubro ▾" (celular). Troca o ?mes= da URL. */
export function MonthPicker({ mes, meses }: { mes: string; meses: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const opcoes = meses.includes(mes) ? meses : [mes, ...meses].sort().reverse();

  return (
    <label className="relative inline-flex min-h-11 items-center">
      <span className="sr-only">Mês</span>
      <span aria-hidden="true" className="pointer-events-none text-[17px] font-bold">
        <span className="min-[760px]:hidden">{nomeMes(mes, true)}</span>
        <span className="hidden min-[760px]:inline">{nomeMes(mes)}</span> ▾
      </span>
      <select
        value={mes}
        onChange={(e) => {
          const p = new URLSearchParams(params);
          p.set("mes", e.target.value);
          p.delete("categoria");
          router.push(`${pathname}?${p.toString()}`);
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {opcoes.map((m) => (
          <option key={m} value={m}>
            {nomeMes(m)}
          </option>
        ))}
      </select>
    </label>
  );
}
