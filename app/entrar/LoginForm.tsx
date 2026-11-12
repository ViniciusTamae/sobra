"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { useSearchParams } from "next/navigation";
import { enviarLink, entrarComGoogle, verificarCodigo, type EstadoLogin } from "./actions";

const ERROS: Record<string, string> = {
  "nao-autorizado": "Este e-mail não tem acesso ao Sobra.",
  "link-invalido": "O link expirou ou já foi usado. Peça outro código.",
  google: "Não deu para entrar com o Google agora. Tente o código por e-mail.",
};

const botaoCta =
  "mt-4 min-h-[54px] w-full rounded-campo bg-cta text-[17px] font-extrabold text-cta-texto disabled:opacity-60";
const campo =
  "min-h-[52px] w-full rounded-campo border border-linha bg-campo px-4 text-[17px] placeholder:text-apagado/70 focus:border-texto focus:outline-none";

function Enviar({ texto, enviando, className }: { texto: string; enviando: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? enviando : texto}
    </button>
  );
}

function Mensagem({ estado }: { estado: { ok: boolean; mensagem: string } | undefined }) {
  if (!estado) return null;
  return (
    <p
      role={estado.ok ? "status" : "alert"}
      className={`mt-4 text-[14px] font-semibold ${estado.ok ? "text-positivo" : "text-estouro"}`}
    >
      {estado.mensagem}
    </p>
  );
}

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const erroUrl = params.get("erro");
  const [envio, enviar] = useActionState<EstadoLogin, FormData>(enviarLink, null);
  const [verificacao, verificar] = useActionState<EstadoLogin, FormData>(verificarCodigo, null);
  const [trocouEmail, setTrocouEmail] = useState<EstadoLogin>(null);

  // Etapa 2: depois de enviar, a tela pede o código.
  const emailEnviado = envio?.ok && envio !== trocouEmail ? envio.email : undefined;

  if (emailEnviado) {
    return (
      <div>
        <p className="text-[16px]">
          Se este e-mail tiver acesso, enviamos um código de 6 números para
          <strong className="mt-1 block [overflow-wrap:anywhere]">{emailEnviado}</strong>
        </p>
        <form action={verificar} className="mt-5">
          <input type="hidden" name="email" value={emailEnviado} />
          <input type="hidden" name="next" value={next} />
          <label htmlFor="codigo" className="mb-2 block text-[15px] font-bold">
            Código
          </label>
          <input
            id="codigo"
            name="codigo"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            required
            autoFocus
            placeholder="000000"
            className={`${campo} valor text-center text-[26px] font-bold tracking-[0.4em]`}
          />
          <Enviar texto="Entrar" enviando="Conferindo…" className={botaoCta} />
          <Mensagem estado={verificacao ?? undefined} />
        </form>

        <div className="mt-6 flex justify-between text-[14px]">
          <button type="button" className="min-h-11 text-apagado underline" onClick={() => setTrocouEmail(envio)}>
            Trocar e-mail
          </button>
          <form action={enviar}>
            <input type="hidden" name="email" value={emailEnviado} />
            <input type="hidden" name="next" value={next} />
            <Enviar texto="Reenviar código" enviando="Reenviando…" className="min-h-11 text-apagado underline" />
          </form>
        </div>
      </div>
    );
  }

  // Etapa 1: Google ou e-mail.
  const estado = envio && !envio.ok ? envio : erroUrl && ERROS[erroUrl] ? { ok: false, mensagem: ERROS[erroUrl] } : undefined;

  return (
    <div>
      <form action={entrarComGoogle}>
        <input type="hidden" name="next" value={next} />
        <Enviar
          texto="Entrar com Google"
          enviando="Abrindo o Google…"
          className="min-h-[52px] w-full rounded-campo border-[1.5px] border-texto text-[16px] font-semibold disabled:opacity-60"
        />
      </form>

      <div className="my-5 flex items-center gap-4 text-[14px] text-apagado" aria-hidden="true">
        <span className="h-px flex-1 bg-linha" />
        ou
        <span className="h-px flex-1 bg-linha" />
      </div>

      <form action={enviar} noValidate>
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
          // Depois de um erro o React limpa o formulário: devolve o que foi digitado.
          defaultValue={(envio && !envio.ok ? envio.email : undefined) ?? trocouEmail?.email}
          placeholder="voce@email.com"
          className={campo}
        />
        <Enviar texto="Receber código de acesso" enviando="Enviando…" className={botaoCta} />
        <Mensagem estado={estado} />
      </form>
    </div>
  );
}
