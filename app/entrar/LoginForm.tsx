"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useSearchParams } from "next/navigation";
import { enviarLink, entrarComGoogle, type EstadoLogin } from "./actions";

const ERROS: Record<string, string> = {
  "nao-autorizado": "Este e-mail não tem acesso ao Sobra.",
  "link-invalido": "O link expirou ou já foi usado. Peça outro.",
  google: "Não deu para entrar com o Google agora. Tente o link por e-mail.",
};

function BotaoGoogle() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="min-h-[52px] w-full rounded-campo border-[1.5px] border-texto text-[16px] font-semibold disabled:opacity-60"
    >
      {pending ? "Abrindo o Google…" : "Entrar com Google"}
    </button>
  );
}

function BotaoLink() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="mt-4 min-h-[54px] w-full rounded-campo bg-cta text-[17px] font-extrabold text-cta-texto disabled:opacity-60"
    >
      {pending ? "Enviando…" : "Receber link de acesso"}
    </button>
  );
}

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const erroUrl = params.get("erro");
  const [estado, acao] = useActionState<EstadoLogin, FormData>(enviarLink, null);

  const mensagem = estado?.mensagem ?? (erroUrl ? ERROS[erroUrl] : undefined);
  const ok = estado?.ok ?? false;

  return (
    <div>
      <form action={entrarComGoogle}>
        <input type="hidden" name="next" value={next} />
        <BotaoGoogle />
      </form>

      <div className="my-5 flex items-center gap-4 text-[14px] text-apagado" aria-hidden="true">
        <span className="h-px flex-1 bg-linha" />
        ou
        <span className="h-px flex-1 bg-linha" />
      </div>

      <form action={acao} noValidate>
        <input type="hidden" name="next" value={next} />
        <label htmlFor="email" className="mb-2 block text-[15px] font-bold">
          E-mail
        </label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          placeholder="voce@email.com"
          className="min-h-[52px] w-full rounded-campo border border-linha bg-campo px-4 text-[17px] placeholder:text-apagado/70 focus:border-texto focus:outline-none"
        />
        <BotaoLink />
        {mensagem && (
          <p
            role={ok ? "status" : "alert"}
            className={`mt-4 text-[14px] font-semibold ${ok ? "text-positivo" : "text-estouro"}`}
          >
            {mensagem}
          </p>
        )}
      </form>
    </div>
  );
}
