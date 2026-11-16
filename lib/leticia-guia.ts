/**
 * Guia do app para a LeticiaIA: como o Sobra funciona, tela por tela. Vai junto em toda pergunta, para ela
 * responder "como faço…" e "por que…". Também é a resposta do próprio app quando a IA está desligada.
 *
 * REGRA: mudou um fluxo ou o nome de um botão, atualize este guia no mesmo commit.
 * tests/leticia.test.ts confere que toda tela citada aqui existe no app.
 */

/** Telas para onde a LeticiaIA pode mandar (botão "Abrir …" na resposta). Endereço fora daqui é descartado. */
export const TELAS = {
  "/": "Mês",
  "/gastos": "Gastos",
  "/gastos?ver=entradas": "Entradas",
  "/gastos?ver=extrato": "Extrato da conta",
  "/gastos/categorizar": "Categorizar em lote",
  "/gastos/duplicados": "Conferir duplicados",
  "/reserva": "Reserva",
  "/importar": "Importar",
  "/ajustes": "Ajustes",
} as const;
export type Tela = keyof typeof TELAS;

export type SecaoGuia = {
  id: string;
  titulo: string;
  /** Tela onde isso acontece (vira o botão "Abrir …" na resposta do app). */
  tela: Tela | null;
  /** Palavras que levam a esta seção quando a IA está desligada (sem acento, minúsculas). */
  palavras: string[];
  texto: string;
};

export const GUIA: SecaoGuia[] = [
  {
    id: "visao-geral",
    titulo: "O que é o Sobra",
    tela: "/",
    palavras: ["sobra", "app", "funciona", "serve", "telas", "comecar", "inicio"],
    texto:
      "O Sobra mostra quanto entrou, quanto saiu e quanto sobrou em cada mês. As telas são: Mês (o resumo), Gastos " +
      "(a lista, com entradas e extrato), Reserva (a reserva de emergência), Importar (arquivos do banco) e Ajustes. " +
      "No celular elas ficam na barra de baixo; no computador, no menu da esquerda. Os gastos chegam sozinhos pela " +
      "sincronização com o banco ou por arquivo em Importar.",
  },
  {
    id: "mes",
    titulo: "Aba Mês",
    tela: "/",
    palavras: ["mes", "resumo", "sobrou", "barra", "maiores", "fora do padrao", "nas suas contas", "saldo", "setas"],
    texto:
      "A aba Mês mostra quanto sobrou no mês, a barra dos gastos por categoria, fixo × variável, os maiores gastos e " +
      "o que saiu do padrão. As setas ao lado do nome do mês trocam de mês. No mês de hoje aparecem também " +
      "\"Nas suas contas\" (o saldo de cada conta corrente, atualizado a cada sincronização) e \"Próximos meses\".",
  },
  {
    id: "mes-do-cartao",
    titulo: "Por que a compra de um mês aparece em outro",
    tela: "/gastos",
    palavras: ["cartao", "fatura", "vencimento", "fecha", "fechamento", "outro mes", "mes errado", "aberta", "fechou"],
    texto:
      "No cartão, a compra conta no mês em que a fatura vence, que é quando o dinheiro sai da conta. A fatura do " +
      "Nubank fecha 7 dias antes do vencimento: compra feita depois do fechamento vai para a fatura seguinte. Ex.: " +
      "com vencimento dia 6, uma compra de outubro pode contar em novembro. Em Gastos, o bloco do cartão diz " +
      "\"Fatura que vence em … (aberta, fecha em …)\" ou \"(fechou em …)\"; isso se atualiza sozinho.",
  },
  {
    id: "gastos",
    titulo: "Aba Gastos",
    tela: "/gastos",
    palavras: ["gastos", "lista", "entradas", "extrato", "filtro", "banco", "itau", "nubank", "excluir", "apagar", "lancar", "dinheiro", "detalhes"],
    texto:
      "A aba Gastos tem três visões: gastos (só o que saiu, com filtro cartão ou conta e, com dois bancos, filtro por " +
      "banco), entradas e extrato da conta. Tocar num gasto abre os detalhes: trocar a categoria, ligar \"Gasto fixo\" " +
      "ou Excluir. O botão \"+ Gasto\" lança um gasto à mão (ex.: pago em dinheiro). O bloco \"Para revisar\" junta os " +
      "gastos sem categoria e os palpites da IA para você confirmar.",
  },
  {
    id: "usar-sempre",
    titulo: "Trocar a categoria e \"Usar sempre\"",
    tela: "/gastos",
    palavras: ["categoria", "trocar", "usar sempre", "regra", "regras", "trecho", "antigos", "proximos", "sempre"],
    texto:
      "Ao escolher a categoria de um gasto, \"Usar sempre para gastos que contêm …\" cria uma regra pelo trecho da " +
      "descrição. Em \"Aplicar em\" você escolhe: \"Antigos e próximos\", \"Só nos próximos\" ou \"Só nos que já existem\" " +
      "(nos antigos, só os sem categoria ou para revisar). Um contador mostra quantos gastos a regra pega antes de " +
      "salvar. Pix para uma pessoa vira regra pelo nome dela. As regras ficam em Ajustes.",
  },
  {
    id: "lote",
    titulo: "Categorizar em lote",
    tela: "/gastos/categorizar",
    palavras: ["lote", "varios", "todos", "pendentes", "sem categoria", "agrupar", "editar trecho"],
    texto:
      "Em Gastos, o botão \"Categorizar em lote\" junta os gastos sem categoria de todos os meses em grupos pelo mesmo " +
      "trecho. Escolher a categoria de um grupo cria a regra e categoriza o grupo inteiro. \"Editar trecho\" deixa " +
      "juntar formatos diferentes (ex.: só o nome da pessoa num Pix), mostrando quantos gastos ele pega.",
  },
  {
    id: "ia-categorizacao",
    titulo: "Como a IA categoriza",
    tela: "/ajustes",
    palavras: ["ia", "palpite", "inteligencia", "aprende", "acerto", "errou", "categoriza sozinha"],
    texto:
      "O que as regras não pegam vai para a IA, que recebe só o nome do estabelecimento (nunca Pix para pessoas). " +
      "Ela usa como exemplo as categorias que você escolheu para gastos parecidos. Palpite incerto fica em \"Para " +
      "revisar\". Em Ajustes, \"IA de categorização\" mostra quantos palpites você manteve.",
  },
  {
    id: "duplicados",
    titulo: "Conferir duplicados",
    tela: "/gastos/duplicados",
    palavras: ["duplicado", "duplicada", "duplicou", "repetido", "dobro", "duas vezes", "copia"],
    texto:
      "A cada importação e sincronização o app procura lançamentos repetidos: mesma conta, mesmo dia, mesmo valor e " +
      "mesmo nome, ou a mesma compra vinda do arquivo e do banco com o valor ou o dia um pouco diferente. Ele nunca " +
      "apaga sozinho: aparece o aviso \"⚠ … possíveis duplicados para conferir\" em Gastos. Lá você escolhe \"É duplicado\" (fica " +
      "um, com a sua categoria, e a cópia não volta) ou \"São gastos diferentes\" (o app não pergunta de novo).",
  },
  {
    id: "importar",
    titulo: "Importar fatura ou extrato",
    tela: "/importar",
    palavras: ["import", "arquivo", "csv", "ofx", "extrato", "fatura", "subir", "enviar"],
    texto:
      "Na aba Importar, escolha o arquivo CSV ou OFX do Nubank: a fatura do cartão ou o extrato da conta. A prévia " +
      "mostra o que é novo, o que já existe e o que vai para revisar antes de salvar. O que já existe não entra de novo, " +
      "nem o que já veio pela sincronização. Na fatura, o vencimento vem do nome do arquivo (Nubank_AAAA-MM-DD.csv).",
  },
  {
    id: "sincronizacao",
    titulo: "Sincronização com o banco",
    tela: "/ajustes",
    palavras: ["sincronizar", "sincronizacao", "pluggy", "conectar", "banco", "atualizar", "reconectar", "autorizacao", "automatico"],
    texto:
      "Pelo Meu Pluggy, o app lê sozinho o Nubank e o Itaú (só leitura). Roda todo dia às 6h; em Ajustes, " +
      "\"Sincronizar agora\" não espera. A autorização no banco vale 1 ano; quando vencer, o app avisa para reconectar. " +
      "Na primeira vez ele busca todo o histórico; depois, os últimos 30 dias. Arquivo e sincronização juntos não " +
      "duplicam, e compra em dólar entra com o valor em reais.",
  },
  {
    id: "fora-do-total",
    titulo: "O que fica fora dos totais",
    tela: "/gastos?ver=extrato",
    palavras: ["fora do total", "pagamento da fatura", "transferencia", "entre contas", "investimento", "caixinha", "aplicacao", "resgate", "nao conta"],
    texto:
      "Ficam fora de entrou e saiu: o pagamento da fatura (as compras já contaram no cartão), aplicações e resgates de " +
      "investimento (caixinha, RDB) e Pix entre as suas próprias contas (ex.: do Nubank para o Itaú, com o mesmo CPF). " +
      "No extrato eles aparecem como \"Entre suas contas · fora do total\".",
  },
  {
    id: "fixos",
    titulo: "Gastos fixos",
    tela: "/gastos",
    palavras: ["fixo", "fixos", "variavel", "custo fixo"],
    texto:
      "Gasto fixo é o de categoria fixa (definida em Ajustes, em \"Categorias e orçamento\") ou o que você marcou no " +
      "detalhe do gasto com \"Gasto fixo\", que vale para os iguais e os próximos. Os fixos formam o custo fixo do mês, " +
      "que entra na meta automática da reserva.",
  },
  {
    id: "reserva",
    titulo: "Reserva de emergência",
    tela: "/reserva",
    palavras: ["reserva", "meta", "emergencia", "guardado", "aporte", "aplicado", "aplicacao", "simulador", "ritmo"],
    texto:
      "A tela Reserva mostra quanto está guardado, a meta, quantos meses de custo fixo isso cobre e onde está o dinheiro. " +
      "\"Editar meta\" aceita um valor em reais ou a meta automática (meses × custo fixo médio). \"Registrar aporte\" soma " +
      "dinheiro numa aplicação; \"Marcar como aplicado\" move o que estava a aplicar. O simulador mostra quando a meta " +
      "chega guardando mais por mês. O ritmo é a média do que sobrou nos 3 últimos meses fechados.",
  },
  {
    id: "proximos-meses",
    titulo: "Próximos meses e saldo projetado",
    tela: "/",
    palavras: ["proximos meses", "saldo projetado", "parcelas", "comprometido", "cobrancas", "todo mes", "assinatura", "quanto posso gastar"],
    texto:
      "No Mês de hoje, \"Próximos meses\" mostra o saldo projetado (saldo das contas menos a fatura que ainda vence no " +
      "mês e as cobranças da conta que ainda não caíram; salário e outras entradas não contam), as parcelas já " +
      "comprometidas nas próximas faturas e as cobranças de todo mês (o mesmo gasto em 3 dos 4 meses anteriores).",
  },
  {
    id: "ajustes",
    titulo: "Ajustes",
    tela: "/ajustes",
    palavras: ["ajustes", "configuracao", "orcamento", "cor", "categorias", "aparencia", "escuro", "claro", "sair", "sugerir orcamentos"],
    texto:
      "Em Ajustes ficam: \"Categorias e orçamento\" (criar, mudar cor, fixa ou variável, orçamento do mês e " +
      "\"Sugerir orçamentos\"), as regras, os gastos fixos, as últimas importações, a sincronização, a IA de " +
      "categorização, a aparência (claro ou escuro) e o botão de sair.",
  },
  {
    id: "privacidade",
    titulo: "Seus dados e a IA",
    tela: null,
    palavras: ["privacidade", "seguranca", "dados", "cifrado", "criptografia", "o que a ia ve", "envia"],
    texto:
      "Descrições e valores ficam cifrados no banco. A IA só recebe números que o app já calculou e nomes de " +
      "estabelecimentos; nunca Pix para pessoas, CPF ou nomes. Todo número que a IA escreve é conferido com os do app; " +
      "se não bater, quem responde é o próprio app. A conversa com a LeticiaIA não é gravada.",
  },
  {
    id: "leticia",
    titulo: "LeticiaIA",
    tela: null,
    palavras: ["leticia", "voce", "quem e", "ajuda", "perguntar"],
    texto:
      "A LeticiaIA responde sobre os seus números (onde guardar mais, onde gastou mais, quanto ainda pode gastar no mês, " +
      "cobranças fora do normal) e sobre como o app funciona. Ela usa só os números calculados pelo app e não grava a conversa.",
  },
];

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Seção do guia que mais combina com a pergunta (para responder sem IA), ou null. */
export function secaoDoGuia(pergunta: string): SecaoGuia | null {
  const p = semAcento(pergunta);
  let melhor: SecaoGuia | null = null;
  let pontos = 0;
  for (const s of GUIA) {
    // Palavra inteira pelo começo ("import" pega "importo"; "ia" não pega "dia")
    const n = s.palavras.reduce((acc, w) => acc + (new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(p) ? w.split(" ").length : 0), 0);
    if (n > pontos) {
      melhor = s;
      pontos = n;
    }
  }
  return melhor;
}

/** O guia como vai para a IA (sem as palavras-chave). */
export function guiaParaIA() {
  return GUIA.map(({ titulo, tela, texto }) => ({ titulo, tela, texto }));
}
