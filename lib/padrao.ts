import { normalizarDescricao } from "@/lib/parse/normalize";

/**
 * Prefixos que não identificam o estabelecimento ("PAG*JOSEMARIA" → regra "JOSEMARIA").
 * Do mais longo para o mais curto.
 */
const PREFIXOS = [
  "TRANSFERENCIA ENVIADA PELO PIX -",
  "TRANSFERENCIA RECEBIDA PELO PIX -",
  "TRANSFERENCIA ENVIADA -",
  "TRANSFERENCIA RECEBIDA -",
  "TRANSFERENCIA PIX ENVIADA",
  "TRANSFERENCIA PIX RECEBIDA",
  "TRANSFERENCIA PIX",
  "TRANSFERENCIA",
  "COMPRA NO DEBITO -",
  "COMPRA NO DEBITO",
  "PIX TRANSFERENCIA",
  "PIX TRANSF",
  "PIX ENVIADO",
  "PIX RECEBIDO",
  "PIX ENVIO",
  "PIX QRS",
  "PIX QR",
  "PAGTO PIX",
  "PAGAMENTO PIX",
  "ENVIO PIX",
  "TRANSF PIX",
  "TRANSF ",
  "TED ENVIADA",
  "TED RECEBIDA",
  "TED ",
  "DOC ",
  "PAGAMENTO DE BOLETO -",
  "PAG ",
  "PG ",
  "EC ",
  "MP ",
  "PIX ",
];

/** Prefixos de transferência: depois do nome vêm CPF/CNPJ, banco, agência e conta, que não servem para a regra. */
const PREFIXOS_TRANSFERENCIA = PREFIXOS.filter((p) => /^(TRANSF|PIX|TED|DOC|PAGTO PIX|PAGAMENTO PIX|ENVIO PIX)/.test(p));

/** Onde o nome da pessoa acaba numa transferência: depois vêm banco, agência, conta, CPF. */
const FIM_DO_NOME = new Set(["BANCO", "BCO", "AG", "AGENCIA", "CONTA", "CC", "CP", "INSTITUICAO", "PAGAMENTOS", "NU", "ITAU", "IP", "CPF", "CNPJ", "CHAVE"]);

/**
 * Só o nome numa transferência: sem data, código, CPF mascarado ("•••.123.456-••"), banco, agência e conta.
 * "SAMUEL EXEMPLO 15/10" → "SAMUEL EXEMPLO"; "SAMUEL EXEMPLO BANCO X AG 1" → "SAMUEL EXEMPLO".
 */
export function nomeDaTransferencia(s: string): string {
  const nome: string[] = [];
  for (const p of s.split(" - ")[0].split(/[\s|/]+/)) {
    if (!p || p === "-") continue;
    if (FIM_DO_NOME.has(p) && nome.length > 0) break;
    if (/\d/.test(p) || /^[.\-•]+$/.test(p)) {
      if (nome.length > 0) break; // número depois do nome: data, código, conta
      continue;
    }
    nome.push(p);
  }
  return nome.join(" ");
}

/**
 * Sugere o trecho para "Usar sempre para …": a descrição normalizada sem prefixos genéricos.
 * Em transferências (Pix), fica só o nome de quem recebeu ou enviou.
 */
export function sugerirPadrao(descricao: string): string {
  let s = normalizarDescricao(descricao);
  let transferencia = false;
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const p of PREFIXOS) {
      if (s.startsWith(p) && s.length > p.length) {
        if (PREFIXOS_TRANSFERENCIA.includes(p)) transferencia = true;
        s = s.slice(p.length).replace(/^[\s-]+/, "");
        mudou = true;
      }
    }
  }
  if (transferencia) {
    const nome = nomeDaTransferencia(s);
    return (nome.replace(/[^A-Z0-9]/g, "").length >= 3 ? nome : s.split(" - ")[0]).slice(0, 60).trim();
  }
  const curto = semSufixos(s);
  return (curto.replace(/[^A-Z0-9]/g, "").length >= 3 ? curto : s).slice(0, 60).trim();
}

/** Estados (UF) e cidades que as maquininhas põem no fim da descrição ("PADARIA EXEMPLO SAO PAULO BR"). */
const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const CIDADES = [
  "SAO PAULO", "RIO DE JANEIRO", "BELO HORIZONTE", "PORTO ALEGRE", "SAO BERNARDO DO CAMPO", "SAO BERNARDO", "SANTO ANDRE",
  "SAO CAETANO DO SUL", "SAO JOSE DOS CAMPOS", "RIBEIRAO PRETO", "CURITIBA", "BRASILIA", "SALVADOR", "RECIFE", "FORTALEZA",
  "CAMPINAS", "OSASCO", "SANTOS", "GUARULHOS", "BARUERI", "SOROCABA", "JUNDIAI", "NITEROI", "FLORIANOPOLIS", "GOIANIA",
  "MANAUS", "BELEM", "VITORIA", "CUIABA", "NATAL", "MACEIO", "JOAO PESSOA", "TERESINA", "ARACAJU", "CAMPO GRANDE", "OSASC",
];
/** Pedaços que não identificam a loja: país, meio de pagamento, "HELP" e afins. */
const RUIDO = new Set(["BR", "BRA", "BRASIL", "BRAZIL", "NUPAY", "HELP", "LTDA", "ME", "EIRELI", "SA", "S/A", "COM"]);

/**
 * Tira do fim o que muda de um extrato para outro e não identifica a loja: cidade/UF, país, domínio
 * ("HELP.UBER.COM"), números/códigos e o meio de pagamento ("IFOOD - NUPAY" → "IFOOD").
 * Assim a mesma loja casa vindo do CSV e do banco (Pluggy), que escrevem o fim diferente.
 */
export function semSufixos(s: string): string {
  let palavras = s
    .split(" ")
    .filter((p) => p && p !== "-" && !/\d/.test(p) && !/\.[A-Z]/.test(p)); // números/códigos e domínios (UBER.COM)
  let mudou = true;
  while (mudou && palavras.length > 1) {
    mudou = false;
    const fim = palavras[palavras.length - 1];
    if (UFS.has(fim) || RUIDO.has(fim)) {
      palavras = palavras.slice(0, -1);
      mudou = true;
      continue;
    }
    const texto = palavras.join(" ");
    const cidade = CIDADES.find((c) => texto.endsWith(` ${c}`) && texto.length > c.length + 1);
    if (cidade) {
      palavras = texto.slice(0, -cidade.length - 1).split(" ");
      mudou = true;
    }
  }
  return palavras.join(" ").replace(/[\s-]+$/, "").trim();
}

/** Valida e normaliza um padrão digitado. Precisa de pelo menos 3 caracteres úteis. */
export function normalizarPadrao(padrao: string): string | null {
  const p = normalizarDescricao(padrao);
  return p.replace(/[^A-Z0-9]/g, "").length >= 3 ? p : null;
}

/**
 * Descrição curta para listas: o que identifica o gasto vem primeiro.
 *   "Transferência enviada pelo Pix - Fulano - •••.000.000-•• - BANCO …" → "Pix para Fulano"
 *   "Transferência recebida pelo Pix - Empresa - 00.000…"                → "Pix de Empresa"
 *   "Compra no débito - MERCEARIA EXEMPLO"                               → "Débito · MERCEARIA EXEMPLO"
 * A descrição original continua guardada e aparece nos detalhes.
 */
export function descricaoCurta(original: string): string {
  const s = original.trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^Transfer[êe]ncia enviada(?: pelo Pix)? - (.+?)(?: - |$)/i))) return `Pix para ${m[1].trim()}`;
  if ((m = s.match(/^Transfer[êe]ncia recebida(?: pelo Pix)? - (.+?)(?: - |$)/i))) return `Pix de ${m[1].trim()}`;
  if ((m = s.match(/^Compra no d[ée]bito - (.+)$/i))) return `Débito · ${m[1].trim()}`;
  return s;
}
