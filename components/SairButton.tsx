"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { sair } from "@/app/(app)/actions";

function Botao({ className, title, children }: { className: string; title?: string; children?: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className} title={title} aria-label={children ? "Sair" : undefined}>
      {pending ? <span className="menu-fechado:sr-only">Saindo…</span> : (children ?? "Sair")}
    </button>
  );
}

export function SairButton({
  className = "",
  formClassName,
  title,
  children,
}: {
  className?: string;
  /** Classes do <form> (ele é quem fica no layout: ex. mt-auto). */
  formClassName?: string;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <form action={sair} className={formClassName}>
      <Botao className={`min-h-11 disabled:opacity-60 ${className}`} title={title}>
        {children}
      </Botao>
    </form>
  );
}
