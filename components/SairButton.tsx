"use client";

import { useFormStatus } from "react-dom";
import { sair } from "@/app/(app)/actions";

function Botao({ className }: { className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? "Saindo…" : "Sair"}
    </button>
  );
}

export function SairButton({ className = "" }: { className?: string }) {
  return (
    <form action={sair}>
      <Botao className={`min-h-11 disabled:opacity-60 ${className}`} />
    </form>
  );
}
