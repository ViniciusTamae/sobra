import { prepararBancoTeste } from "../helpers/supabase-local";
import { EMAIL_TESTE } from "./constantes";

/** Uma vez por rodada: banco de testes novo, com o e-mail dos testes ponta a ponta autorizado. */
export default function setup() {
  prepararBancoTeste(EMAIL_TESTE);
}
