// PLUGGY FALSO para os testes ponta a ponta: responde como a API do Pluggy, com dados inventados.
// Nunca usado fora dos testes (o app só fala com ele via PLUGGY_BASE_URL).
//   Item "item-teste": UPDATED, consentimento válido por 1 ano (POST /__modo {"modo":"expirado"} simula o vencimento).
//   Nubank: cartão com 2 compras ontem (Netflix 55,90 e Padaria Exemplo 23,50); conta com 1 entrada (1.500,00)
//   e um Pix de 200,00 para o Itaú (mesmo CPF fictício dos dois lados); Academia Exemplo 99,90 nos 3 meses anteriores;
//   no cartão, uma parcela futura (Loja Parcelada Exemplo 80,00 daqui a 45 dias).
//   Itaú (item "item-itau"): conta com o Pix de 200,00 que chegou e uma compra no débito (Mercado Itaú Exemplo 15,00).
import http from "node:http";

const PORTA = Number(process.env.PORTA_PLUGGY_FALSO ?? 3198);
let modo = "normal";

const diaSP = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
// Tudo com a data de hoje: o mês de hoje sempre tem movimento (o bloco "Nas suas contas" do Mês aparece).
const ontem = () => `${diaSP(new Date())}T00:00:00.000Z`;
const emDias = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
/** Dia 5 de k meses atrás (para cobranças que se repetem). */
const mesesAtras = (k) => {
  const [a, m] = diaSP(new Date()).split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 - k, 5));
  return `${d.toISOString().slice(0, 10)}T12:00:00.000Z`;
};

const EU = { documentNumber: { value: "000.000.000-00" } }; // CPF fictício
const eu = { payer: EU, receiver: EU };

function rotas(url) {
  const u = new URL(url, "http://x");
  if (u.pathname === "/items/item-itau") return { id: "item-itau", status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: emDias(0), consentExpiresAt: emDias(365) };
  if (u.pathname === "/accounts" && u.searchParams.get("itemId") === "item-itau") return { results: [{ id: "itau-teste", type: "BANK", subtype: "CHECKING_ACCOUNT", name: "itau", balance: 250 }] };
  if (u.pathname === "/items/item-teste") {
    return modo === "expirado"
      ? { id: "item-teste", status: "LOGIN_ERROR", executionStatus: "USER_AUTHORIZATION_EXPIRED", error: { code: "USER_AUTHORIZATION_EXPIRED" }, lastUpdatedAt: emDias(-2), consentExpiresAt: emDias(-1) }
      : { id: "item-teste", status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: emDias(0), consentExpiresAt: emDias(365) };
  }
  if (u.pathname === "/accounts") {
    return {
      results: [
        { id: "cartao-teste", type: "CREDIT", subtype: "CREDIT_CARD", name: "platinum", creditData: { balanceDueDate: emDias(10).slice(0, 10) } },
        { id: "conta-teste", type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Nu Pagamentos S.A.", balance: 1000 },
      ],
    };
  }
  if (u.pathname === "/bills") return { results: [] };
  if (u.pathname === "/v2/transactions") {
    const conta = u.searchParams.get("accountId");
    const results =
      conta === "cartao-teste"
        ? [
            { id: "tx-1", description: "Netflix.com", amount: 55.9, date: ontem(), type: "DEBIT", status: "POSTED" },
            { id: "tx-2", description: "Padaria Exemplo", amount: 23.5, date: ontem(), type: "DEBIT", status: "PENDING" },
            // parcela futura: vai para "Já comprometido com parcelas", não para os gastos
            { id: "tx-9", description: "Loja Parcelada Exemplo", amount: 80, date: emDias(45), type: "DEBIT", status: "PENDING" },
          ]
        : conta === "itau-teste"
          ? [
              { id: "tx-5", description: "PIX RECEBIDO EU MESMO", amount: 200, date: ontem(), type: "CREDIT", status: "POSTED", paymentData: eu },
              { id: "tx-6", description: "Mercado Itaú Exemplo", amount: -15, date: ontem(), type: "DEBIT", status: "POSTED" },
            ]
          : [
              { id: "tx-3", description: "Transferência recebida", amount: 1500, date: ontem(), type: "CREDIT", status: "POSTED" },
              { id: "tx-4", description: "Transferência enviada pelo Pix - EU MESMO", amount: -200, date: ontem(), type: "DEBIT", status: "POSTED", paymentData: eu },
              // cobrança todo mês (3 meses seguidos)
              ...[1, 2, 3].map((k) => ({ id: `tx-ac${k}`, description: "Pagamento de boleto - ACADEMIA EXEMPLO", amount: -99.9, date: mesesAtras(k), type: "DEBIT", status: "POSTED" })),
            ];
    return { results, next: null };
  }
  return null;
}

http
  .createServer((req, res) => {
    let corpo = "";
    req.on("data", (c) => (corpo += c));
    req.on("end", () => {
      const json = (status, obj) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(obj));
      };
      if (req.method === "GET" && req.url === "/__saude") return json(200, { ok: true });
      if (req.method === "POST" && req.url === "/__modo") {
        modo = JSON.parse(corpo || "{}").modo ?? "normal";
        return json(200, { modo });
      }
      if (req.method === "POST" && req.url === "/auth") {
        const { clientId, clientSecret } = JSON.parse(corpo || "{}");
        return clientId === "cliente-teste" && clientSecret === "segredo-teste" ? json(200, { apiKey: "chave-teste" }) : json(401, { code: "CLIENT_KEYS_UNAUTHORIZED" });
      }
      if (req.headers["x-api-key"] !== "chave-teste") return json(403, { message: "sem chave" });
      const r = rotas(req.url ?? "/");
      return r ? json(200, r) : json(404, { message: "não existe" });
    });
  })
  .listen(PORTA, () => console.log(`Pluggy falso em http://localhost:${PORTA}`));
