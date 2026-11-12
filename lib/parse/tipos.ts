/** Formato padrão de uma transação depois da leitura e limpeza (antes de categorizar e salvar). */
export type TransacaoLida = {
  /** AAAA-MM-DD */
  data: string;
  /** Descrição como veio no extrato. */
  descricaoOriginal: string;
  /** Centavos; negativo = gasto, positivo = entrada. */
  valorCentavos: number;
  /** Id do banco quando o arquivo tem (OFX FITID, "Identificador" do extrato da conta). */
  idExterno?: string;
  /** Pagamento de fatura e afins: guardado, mas fora dos totais. */
  ignorarNoTotal: boolean;
};

export type TipoConta = "cartao" | "conta";
export type Formato = "csv" | "ofx";

export type ErroLinha = { linha: number; motivo: string };

export type ResultadoLeitura = {
  banco: "nubank";
  tipo: TipoConta;
  formato: Formato;
  /** Rótulo para a tela, ex.: "Fatura do cartão Nubank". */
  descricaoTipo: string;
  transacoes: TransacaoLida[];
  /** Linhas que não deu para ler (o resto do arquivo segue). */
  erros: ErroLinha[];
  /** Vencimento da fatura, quando dá para saber pelo nome do arquivo (AAAA-MM-DD). */
  vencimento?: string;
};

export class ErroFormato extends Error {}
