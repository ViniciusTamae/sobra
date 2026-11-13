import "server-only";
import { db } from "@/lib/db";
import { cifrar, decifrar, hmac } from "@/lib/crypto";
import { ErroIA, gerarJson, iaLigada } from "@/lib/ai";
import { dicaDoApp, filtrarDicas, montarPedidoDica, montarResumoParaIA, SCHEMA_DICA } from "@/lib/dica";
import { resumoParaTela } from "@/lib/resumo";

export type Dica = {
  mes: string;
  dicas: string[];
  origem: "ia" | "app";
  /** Por que não veio da IA (desligada, falhou, inventou número). */
  aviso?: string;
};

const CTX = { resumo: "analises.resumo", texto: "analises.texto_ia", hash: "analises.resumo_hash" } as const;

/**
 * Dica do mês. Fica guardada cifrada em `analises` e só é refeita quando o resumo muda
 * (dados novos) ou quando pedirem (forcar). Assim a cota grátis da IA não é gasta à toa.
 */
export async function dicaDoMes(mes: string, forcar = false): Promise<Dica> {
  const r = await resumoParaTela(mes);
  if (!r.temDados) return { mes, dicas: [], origem: "app" };
  const resumo = montarResumoParaIA(r);
  const hash = hmac(JSON.stringify(resumo), CTX.hash);

  const [salva] = await db()<{ texto_ia_cifrado: string; resumo_hash: string | null; origem: "ia" | "app" }[]>`
    select texto_ia_cifrado, resumo_hash, origem from analises where mes = ${mes}`;
  // Reaproveita a dica da IA se nada mudou. A do app é barata: refaz para tentar a IA de novo.
  if (salva && salva.resumo_hash === hash && salva.origem === "ia" && !forcar) {
    return { mes, dicas: JSON.parse(decifrar(salva.texto_ia_cifrado, CTX.texto)) as string[], origem: "ia" };
  }

  let dicas: string[] = [];
  let aviso: string | undefined;
  if (iaLigada()) {
    try {
      dicas = filtrarDicas(await gerarJson(montarPedidoDica(resumo), SCHEMA_DICA, { maxTokens: 700, temperatura: 0.4 }), resumo);
      if (dicas.length === 0) aviso = "A IA citou números que não estão no resumo; mostrando a dica do app.";
    } catch (e) {
      aviso = e instanceof ErroIA ? e.message : "A IA falhou; mostrando a dica do app.";
    }
  } else {
    aviso = "IA não configurada; mostrando a dica do app.";
  }
  const origem: Dica["origem"] = dicas.length > 0 ? "ia" : "app";
  if (origem === "app") dicas = dicaDoApp(r);

  await db()`
    insert into analises (mes, resumo_cifrado, texto_ia_cifrado, provisorio, resumo_hash, origem)
    values (${mes}, ${cifrar(JSON.stringify(resumo), CTX.resumo)}, ${cifrar(JSON.stringify(dicas), CTX.texto)}, ${r.provisorio}, ${hash}, ${origem})
    on conflict (mes) do update set
      resumo_cifrado = excluded.resumo_cifrado, texto_ia_cifrado = excluded.texto_ia_cifrado,
      provisorio = excluded.provisorio, resumo_hash = excluded.resumo_hash, origem = excluded.origem, criado_em = now()`;

  return { mes, dicas, origem, ...(aviso ? { aviso } : {}) };
}
