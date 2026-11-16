# Mapa: o que falta fazer

Lista viva das próximas tarefas, na ordem combinada. A SPEC continua sendo a referência; aqui ficam as
dores de uso que apareceram depois das Partes 1–6. Cada item sai daqui quando for entregue (com testes e CI).

## 1. Categorizar em lote: o mesmo Pix aparece em vários grupos (corrigido em 16/11/2026, conferir com dados reais)

- **Dor:** escolher a categoria do Pix para o Samuel (professor de inglês) não pegava os outros Pix para ele.
- **Feito:** o trecho de um Pix agora é só o nome (sem data, código, CPF mascarado, banco, agência, conta),
  em vários formatos (arquivo do Nubank, "PIX ENVIADO", "PIX TRANSF", "Pix enviado|Nome", TED…); e no lote
  dá para **editar o trecho** (ex.: só "SAMUEL") vendo quantos gastos ele pega antes de categorizar.
- **Falta:** confirmar no uso real que os Pix para o Samuel viraram um grupo só. Se algum formato escapar,
  mandar a descrição (pode cobrir CPF/sobrenome) para incluir no teste.
- Pix para pessoas nunca vai para a IA (regra de privacidade): quem resolve é a regra pelo nome.

## 2. Conferir duplicados (plano aprovado em 16/11/2026)

- Depois de cada importação e sincronização (e uma vez em tudo o que existe): mesma conta + mesmo dia +
  mesmo valor + mesmo nome = provável duplicado.
- Nunca apagar sozinho: tela "Conferir duplicados" (celular e computador) com "É duplicado: apagar a cópia"
  (mantém a categorizada) ou "São gastos diferentes" (lembra a decisão por HMAC, migration 0012).
- Avisos em Gastos, Importar e "Sincronizar agora".

## 3. IA de categorização mais esperta

- **Dor:** a IA erra lojas que você já corrigiu antes; as correções não ensinam a IA.
- **Passo 1 — mais dados no pedido (sem treinar modelo):** ao categorizar, mandar junto exemplos das suas
  próprias correções parecidas (ex.: "UBER EATS → Delivery", "POSTO X → Transporte"), só de
  estabelecimentos (nunca Pix para pessoas), e as categorias com descrição curta do que entra em cada uma.
  Medir antes/depois: % de palpites que você aceita sem trocar (guardar o aceite/troca de cada palpite).
- **Passo 2 — fine-tune (LoRA), só se o passo 1 não bastar:** exportar pares descrição → categoria das suas
  correções (anonimizados, só estabelecimentos), treinar um LoRA no Workers AI e comparar com o passo 1 na
  mesma métrica. Custo e manutenção maiores: só vale com algumas centenas de correções e ganho medido.

## 4. Outros pendentes

- Deploy na Vercel + Supabase na nuvem (docs/DEPLOY.md): destrava o cron diário da sincronização.
- Completar o cartão antes de set/2026 (faturas antigas por CSV ou pelo Pluggy).
- Avisos no celular (PWA): autorização do banco vencendo, gastos para revisar, duplicados.
- Trocar o Client Secret do Pluggy e o token da Cloudflare (passaram pelo chat).
