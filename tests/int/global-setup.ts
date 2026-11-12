import { prepararBancoTeste } from "../helpers/supabase-local";

export const EMAIL_INT = "int@sobra.local";

/** Uma vez por rodada: banco de testes novo, com o e-mail dos testes de integração autorizado. */
export default function setup() {
  prepararBancoTeste(EMAIL_INT);
}
