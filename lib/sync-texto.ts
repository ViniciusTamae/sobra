/**
 * Textos do painel "Sincronização" (Ajustes). Puro: testado em tests/sync-texto.test.ts.
 * Datas chegam em ISO (UTC) e são mostradas no horário de São Paulo.
 */
import type { EstadoSync } from "@/lib/sync";

/** Dias antes do vencimento do consentimento em que o aviso aparece. */
export const AVISO_CONSENTIMENTO_DIAS = 15;

const diaSP = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const horaSP = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function diaRelativo(dia: string, hoje: string): string {
  const dif = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000);
  if (dif === 0) return "hoje";
  if (dif === 1) return "ontem";
  return `em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

/** "hoje às 06:02", "ontem às 06:01", "em 12/11 às 06:00" */
export function quando(iso: string, hoje: string): string {
  return `${diaRelativo(diaSP(iso), hoje)} às ${horaSP(iso)}`;
}

export const gastosNovos = (n: number) => (n === 0 ? "nada novo" : n === 1 ? "1 lançamento novo" : `${n} lançamentos novos`);

export type TextoSync = {
  /** Linha principal: a última vez que deu certo. */
  linha: string;
  /** Aviso que pede ação (reconectar, falha), ou null. */
  aviso: { tom: "erro" | "atencao"; texto: string } | null;
};

const ERROS: Record<string, string> = {
  credenciais: "O Client ID ou o Secret do Pluggy não conferem.",
  rede: "Não deu para falar com o Pluggy.",
  tempo: "O Pluggy demorou demais para responder.",
};

export function textoSync(e: EstadoSync, hoje: string, agora = new Date()): TextoSync {
  if (!e.configurada) {
    return {
      linha: "Desligada. Falta conectar o Meu Pluggy (Client ID, Secret e item) no servidor.",
      aviso: null,
    };
  }
  const linha = e.ultimaOk
    ? `Última: ${quando(e.ultimaOk.em, hoje)} · ${gastosNovos(e.ultimaOk.inseridas)}`
    : "Ainda não sincronizou. Roda sozinha todo dia às 6h.";

  const u = e.ultima;
  if (u?.situacao === "reconectar") {
    return {
      linha,
      aviso: {
        tom: "erro",
        texto: "A autorização de um dos bancos no Meu Pluggy venceu ou foi revogada. Reconecte em meu.pluggy.ai e, no dashboard do Pluggy, conecte de novo o item MeuPluggy desse banco.",
      },
    };
  }
  if (u?.situacao === "erro") {
    return {
      linha,
      aviso: {
        tom: "erro",
        texto: `A última tentativa (${quando(u.em, hoje)}) falhou. ${ERROS[u.erro ?? ""] ?? `Código: ${u.erro ?? "desconhecido"}.`} O import de arquivo continua funcionando.`,
      },
    };
  }
  if (e.consentimentoAte) {
    const dias = Math.floor((Date.parse(e.consentimentoAte) - agora.getTime()) / 86_400_000);
    if (dias <= AVISO_CONSENTIMENTO_DIAS) {
      const dia = diaSP(e.consentimentoAte);
      return {
        linha,
        aviso: {
          tom: "atencao",
          texto: `A autorização de um dos bancos vence ${dias <= 0 ? "hoje" : `em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`}. Renove em meu.pluggy.ai para não parar.`,
        },
      };
    }
  }
  return { linha, aviso: null };
}

/** "Itaú (conta) · Nubank (conta e cartão)" */
export function textoBancos(bancos: EstadoSync["bancos"]): string | null {
  if (bancos.length === 0) return null;
  const nome = (t: "cartao" | "conta") => (t === "cartao" ? "cartão" : "conta");
  return bancos.map((b) => `${b.banco} (${b.tipos.map(nome).join(" e ")})`).join(" · ");
}
