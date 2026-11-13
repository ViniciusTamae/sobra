# Sobra — Roadmap do app de controle de gastos com IA

2026-11-05 · Tamae

## Visão geral

O Sobra é um site pessoal, feito para funcionar bem no celular, onde eu importo o extrato (CSV/OFX), vejo gráficos de onde o dinheiro vai e recebo um overview com sugestões escrito por um SLM. Roda na Vercel, com login restrito ao meu e-mail. Este documento é a especificação para implementar no Claude Code; a seção "Especificação técnica" no fim tem estrutura, banco, rotas e variáveis.

**Princípio central: o código calcula, a IA interpreta.** Limpeza, somas, comparações e detecção de anomalias são determinísticas. O SLM recebe só o resumo pronto e entra em dois pontos: categorizar o que as regras não pegaram e escrever o overview.

**O que o app responde:**

- Quanto eu gastei no mês e em quais categorias?
- O que mudou em relação ao mês passado?
- Quais gastos fogem do padrão?
- Quais assinaturas e gastos recorrentes eu tenho?
- Quanto sobrou para a reserva de emergência e o que dá para cortar?

## Arquitetura e stack

O navegador lê e limpa o extrato, o Next.js na Vercel guarda os dados e chama a IA, e o Supabase cuida do banco e do login. Tudo em TypeScript, num projeto e num deploy só.

1. **Navegador (Next.js, client):** upload do CSV/OFX, parsing, limpeza, prévia e gráficos.
2. **Backend (Next.js Route Handlers em ****`app/api/*/route.ts`****, Node.js):** salvam transações, categorizam, calculam o resumo e chamam a IA. Rodam como funções serverless da Vercel; toda chave secreta fica aqui.
3. **Banco (Supabase Postgres):** transações, categorias, regras, importações e análises. Dados sensíveis **cifrados pelo app** (AES-256-GCM); só o servidor acessa o banco, pelo usuário `sobra_app`. Ver "Segurança dos dados".
4. **Login (Supabase Auth):** Google ou link mágico por e-mail, só para e-mails da tabela `emails_autorizados` (no banco); o `proxy.ts` protege tudo.
5. **IA (Workers AI via API REST):** o SLM que categoriza e escreve o overview, isolado em `lib/ai.ts` para poder trocar de provedor.

| Camada | Ferramenta | Custo |
|---|---|---|
| Linguagem | TypeScript no frontend e no backend; SQL só para tabelas e RLS | — |
| Framework | Next.js (App Router) | Grátis |
| Hospedagem | Vercel (plano Hobby) | Grátis para uso pessoal |
| Banco e login | Supabase (Postgres + Auth) com `@supabase/ssr` | Plano Free: 500 MB de banco; pausa após 7 dias sem uso |
| Acesso ao banco | `postgres` (postgres.js), conexão direta do servidor com o usuário `sobra_app`; `supabase-js` só para o login | Grátis |
| Estilo | Tailwind CSS (+ shadcn/ui só para inputs/selects, se ajudar) | Grátis |
| Gráficos | Recharts (barras); barra segmentada e blocos da reserva em HTML/CSS | Grátis |
| Parsing | Papaparse (CSV) + parser OFX | Grátis |
| IA | Cloudflare Workers AI pela API REST (Llama 3.x 8B ou Qwen pequeno) | Grátis até 10.000 neurons/dia |
| Testes | Vitest | Grátis |

**Por que não um backend separado:** as rotas do Next.js já são o backend. As Edge Functions do Supabase (TypeScript/Deno) não são necessárias. Python só entra fora do app, se um dia houver fine-tune (Colab).

**Pausa do Supabase Free:** o projeto pausa após uma semana sem atividade no banco; usar o app semanalmente já conta como atividade, e o cron diário da Fase 5 resolve de vez.

**Alternativa 100% local (Fase 0):** Python + pandas no meu PC, só para validar a lógica de limpeza e cálculo antes de ir para o Next.js.

## Dados

O app só precisa de três campos de cada transação: data, descrição e valor. Todo o resto é derivado.

**Fontes de entrada (começar pelo Nubank):**

- Fatura do cartão Nubank em CSV (exportada pelo app)
- Extrato da conta em CSV ou OFX
- Depois: outros bancos, cada um com um "adaptador" que converte para o formato padrão

Exemplo do formato padrão depois da limpeza:

```csv
data,descricao,valor,conta,categoria,origem_categoria
2026-10-03,IFOOD *RESTAURANTE X,-45.90,nubank_cartao,Alimentação,regra
2026-10-05,UBER *TRIP,-18.40,nubank_cartao,Transporte,regra
2026-10-10,PAG*JOSEMARIA,-60.00,nubank_conta,Outros,ia
2026-10-05,PIX RECEBIDO CLIENTE,4500.00,nubank_conta,Receita PJ,regra
```

**Tabelas no ****banco (Postgres; SQL completo na Especificação técnica)****:**

| Tabela | Campos principais | Para quê |
|---|---|---|
| transacoes | id, data, descricao, valor, conta, categoria_id, origem_categoria, hash | Histórico completo; o hash evita importar a mesma linha duas vezes |
| categorias | id, nome, tipo (fixo/variável/receita), orçamento_mensal | Agrupar gastos e comparar com limite |
| regras | id, padrao (ex.: "UBER"), categoria_id | Categorização automática; cresce a cada correção minha |
| importacoes | id, arquivo, data, linhas | Saber o que já foi importado |
| analises | id, mes, resumo_json, texto_ia | Guardar o overview de cada mês sem gastar IA de novo |

**Categorias iniciais:** Moradia, Ajuda ao tio, Alimentação (mercado), Alimentação (delivery/restaurante), Transporte, Carro, Assinaturas, Saúde, Educação (FIAP), Lazer, Compras, Impostos PJ, Investimentos/Reserva, Receita PJ, Outros.

**Fixo vs. variável** é o campo mais importante: é ele que alimenta a meta de reserva (6 meses de custo fixo). Além da categoria, um gasto pode ser marcado como **fixo** nos detalhes ("Gasto fixo"), ex.: conta de celular numa categoria variável. A marca vale para o gasto e os iguais (pela descrição, também nos próximos meses) e aparece em Ajustes → Gastos fixos.

## Pipeline

Cada importação passa por cinco etapas; só a 3 (em parte) e a 5 usam IA.

1. **Importar:** ler o CSV/OFX com Papaparse e detectar o banco pelo cabeçalho.
2. **Limpar (código):**
   - converter "1.234,56" em número e datas para AAAA-MM-DD
   - padronizar sinal (gasto negativo, entrada positiva)
   - remover duplicadas pelo hash (data + descrição + valor)
   - marcar pagamento de fatura e transferências entre minhas contas para não contar o gasto duas vezes
   - normalizar a descrição (maiúsculas, tirar "*" e códigos)
3. **Categorizar:**
   - primeiro as regras da tabela `regras` (ex.: contém "IFOOD" → Delivery)
   - o que sobrar vai em lote para o SLM, que devolve categoria + confiança em JSON
   - eu reviso as de baixa confiança na tela; cada correção vira uma regra nova
4. **Calcular (código):**
   - total por categoria e por fixo/variável
   - variação vs. mês anterior e vs. média dos últimos 3 meses
   - top 10 maiores gastos
   - anomalias: gasto acima de média + 2 desvios da categoria, ou categoria que subiu mais de 30%
   - recorrentes: mesma descrição e valor parecido em 2+ meses (assinaturas)
   - taxa de poupança: (receita − gastos) / receita, e progresso da reserva
5. **Interpretar (IA):** a rota /api/analise monta um JSON com os resultados da etapa 4, manda para o SLM e salva o texto em `analises`.

**Como o Sobra conta (decidido na Parte 3):** entrou = valores positivos do **extrato da conta** (fora pagamento de fatura); saiu = gastos, com **estorno no cartão abatendo o gasto** (não é renda); sobrou = entrou − saiu. **Mês de referência:** gastos do cartão contam no **mês em que a fatura vence** (lido do nome `Nubank_AAAA-MM-DD.csv`), porque é quando o dinheiro sai da conta; conta, dinheiro e fatura sem vencimento conhecido contam no mês da própria data. A data real da compra continua na lista e na busca. Reimportar a fatura com o vencimento corrige o mês do que já existia. **Investimentos:** aplicação e resgate (RDB, caixinha) não são gasto nem renda: ficam fora dos totais, na categoria Investimentos/Reserva. **Cores:** cada categoria tem uma cor só dela (o banco garante). **Aba Gastos em 3 visões:** Gastos (só saídas, em dois blocos — *Cartão de crédito*, com a fatura que vence no mês e o período das compras, e *Conta · débito, Pix e dinheiro* — cada um com seu total; filtro Tudo · Cartão · Conta), Entradas (salário, Pix recebido) e Extrato da conta (tudo, com totais de entrada, gasto, fatura paga, guardado e resgatado). **Reserva automática:** o valor informado vira o ponto de partida; aplicações somam e resgates subtraem depois dele. Por isso, para a sobra ser real, importe a fatura **e** o extrato da conta de cada mês. Recorrente = mesma descrição **uma vez por mês** em 2+ meses, com valor até 10% da mediana. A reserva atual é informada tocando no bloco da reserva (gravada cifrada) e aparece também em Ajustes na Parte 5.

Regra de ouro: nenhum número exibido na tela sai da IA. Se o texto da IA citar um valor, ele tem que vir do JSON que ela recebeu.

### Atualização dos gastos

Da Fase 1 à 4, os gastos entram por importação manual do extrato; a atualização automática fica para a Fase 5.

**Rotina manual (Fases 1–4):**

1. Uma vez por semana ou no fechamento da fatura, exportar o CSV no app do Nubank.
2. No Sobra, tocar em **Importar** e escolher o arquivo.
3. Prévia: "42 no arquivo · 30 novas · 12 já existentes"; confirmar.
4. Só as novas entram (hash evita duplicadas, mesmo com períodos sobrepostos); as de categoria duvidosa vão para revisão.
5. Gráficos atualizam na hora; o overview da IA é refeito sob demanda ou no fechamento do mês.

**Cuidados:**

- **Fatura aberta:** mês fica marcado como "provisório" até importar a fatura fechada.
- **Pagamento de fatura:** marcado na limpeza para não contar o gasto duas vezes.
- **Gasto em dinheiro:** botão **+ Gasto** para lançar na mão pelo celular.
- **Correções:** tocar no gasto para mudar categoria, dividir ou excluir; "aplicar a todas" vira regra nova.

**Automático (Fase 5):** Meu Pluggy conectado ao Nubank via Open Finance + Vercel Cron Job chamando /api/sync todo dia; os gastos do dia anterior entram sozinhos pelo mesmo pipeline. O consentimento precisa ser renovado no banco quando expirar, e o import de CSV continua como plano B.

## Gráficos e telas

O dashboard mensal responde "onde estou gastando mais" em um olhar; cada gráfico responde uma pergunta só.

| Gráfico | Pergunta que responde | Tipo |
|---|---|---|
| Cards do topo | Quanto entrou, saiu e sobrou no mês? Quanto falta para a reserva? | Números grandes + barra de progresso da meta |
| Gastos por categoria | Onde vai a maior parte do dinheiro? | Barras horizontais ordenadas do maior para o menor |
| Evolução mensal | Estou gastando mais ou menos ao longo do tempo? | Linha (gasto total e receita, últimos 6–12 meses) |
| Variação vs. mês anterior | O que mais subiu ou caiu? | Barras positivas/negativas por categoria |
| Fixo vs. variável | Quanto do gasto é obrigatório? | Barra empilhada única (100%) |
| Gasto por dia | Em que dias eu mais gasto? | Barras por dia do mês ou heatmap de calendário |
| Top 10 gastos | Quais compras pesaram mais? | Tabela |
| Recorrentes | Quais assinaturas eu pago? | Tabela com valor mensal e anual |

Prefira barras ordenadas a gráfico de pizza: com 10+ categorias a pizza fica ilegível.

**Telas:**

1. **Importar:** arrastar o arquivo, prévia das linhas, confirmar.
2. **Revisar categorias:** lista das transações que a IA categorizou com baixa confiança; corrijo com um clique.
3. **Dashboard do mês:** cards, gráficos e o overview da IA no topo.
4. **Transações:** tabela com busca e filtro por categoria, conta e período.
5. **Configurações:** categorias, orçamento por categoria, regras e meta da reserva.

### Celular primeiro (responsivo)

O uso principal no celular é consultar: abrir, ver quanto sobrou e ler o overview. Por isso o layout é desenhado primeiro para telas de ~360–400 px e depois expandido para o desktop.

| Elemento | No celular | No desktop |
|---|---|---|
| Navegação | Barra inferior com 4 abas: Dashboard, Transações, Importar, Ajustes | Menu lateral |
| Cards do topo | Grade 2×2 | Linha com 4 cards |
| Overview da IA | Logo abaixo dos cards, recolhível | Coluna ao lado dos gráficos |
| Gráficos | Um por vez, largura total; barras horizontais (cabem melhor em tela estreita) | Grade com 2 colunas |
| Tabelas (transações, top 10) | Viram lista de cartões: descrição, categoria e valor | Tabela completa com filtros |
| Importar | Botão que abre os arquivos do celular (dá para exportar a fatura no app do Nubank e importar na hora) | Arrastar e soltar |

**Como fazer:**

- **Tailwind CSS** para o layout responsivo (classes como `grid-cols-2 md:grid-cols-4`).
- **Recharts** com `ResponsiveContainer`, para os gráficos se ajustarem à largura; tooltip por toque.
- **PWA simples** (manifest + ícone): "Adicionar à tela inicial" e o Sobra abre como um app, sem barra do navegador.
- **Login no celular:** o Supabase Auth funciona igual (Google ou link por e-mail); configurar a sessão para durar algumas semanas e não pedir código toda vez.
- **Testar:** modo dispositivo do Chrome DevTools durante o desenvolvimento e, de tempos em tempos, abrir no celular de verdade.

### Identidade visual: estilo Feira

Estilo escolhido em 05/11/2026 ([canvas com as opções](https://claude.ai/artifact/XkfW7FqaKzKKUgGfrCQByP)): cores chapadas de feira, tipografia condensada, poucos cartões e muito espaço. Modo claro e escuro, seguindo o tema do celular.

| Token | Claro | Escuro |
|---|---|---|
| Fundo | #F6F1E8 | #1A1916 |
| Texto | #1A1916 | #F3EEE4 |
| Texto secundário | #5E584D | #ADA698 |
| Linhas / vazio | #DDD5C6 | #38352F |
| Positivo (subiu a sobra) | #3F6E3E | #8FC48D |

**Cores das categorias (iguais nos dois modos):** Moradia #C8452A (tomate), Mercado #E9A93B (mostarda), Família #2E5EAA (cobalto), Delivery #8E4162 (ameixa), Transporte #4E7D4D (sálvia), Outros #A39A8A / #6E685D.

**Tipografia:** Archivo (Google Fonts), com largura variável: condensada e peso 900 nos números grandes, larga no logo, normal no texto. Números sempre com `tabular-nums`.

**Padrões da tela:**

- O valor que sobrou é o maior elemento da tela.
- Divisão do dinheiro como uma barra única segmentada + legenda em duas colunas (em vez de pizza ou várias barras).
- Reserva como 10 blocos (cada um = 10% da meta).
- Dica da IA como texto corrido com a etiqueta "dica", sem cartão.
- Navegação inferior só com texto; aba ativa sublinhada.

### Versão para computador

No computador, o Dashboard é a mesma página do celular, mas fluida: em tela larga ganha menu lateral e duas colunas; em tela estreita tudo empilha e volta ao layout mobile. Um código só para os dois ([ver no canvas](https://claude.ai/artifact/XkfW7FqaKzKKUgGfrCQByP)).

| Região | O que mostra | No celular vira… |
|---|---|---|
| Menu lateral (~200 px) | Logo "sobra" + Mês, Gastos, Importar, Ajustes (só texto, ativo sublinhado) | Barra inferior com as mesmas 4 abas |
| Topo | Seletor de mês + botão "Importar extrato" | Seletor de mês no cabeçalho; importar fica na aba |
| Coluna esquerda (3/5) | "Sobrou este mês" em ~104 px, barra segmentada e legenda em 3 colunas | Mesmo bloco, legenda em 2 colunas |
| Coluna direita (2/5) | Reserva em 10 blocos + dicas da IA (até 2) | Abaixo da barra, uma dica só |
| Embaixo, esquerda | Gráfico "Quanto sobrou por mês" (últimos 6 meses; mês atual em destaque, anteriores apagados) | Entra na Fase 4, abaixo da dica |
| Embaixo, direita | "Maiores gastos": top 5 com cor da categoria, data e valor | Fica na aba Gastos |

**Regras de layout (para implementar com Tailwind):**

- Container com largura máxima de ~1120 px; margens de 40 px no desktop, 20–22 px no celular.
- Menu + conteúdo numa linha com `flex-wrap`: conteúdo com `flex: 999 1 560px` e `min-width: 0`, menu com `flex: 1 1 200px`; abaixo de ~760 px o menu vai para a barra inferior.
- Colunas com `flex-wrap` e proporção 3:2 (`flex: 3 1 420px` e `flex: 2 1 300px`), espaço de 48 px entre elas.
- Separadores são linhas de 1 px, não cartões com sombra.
- Modo escuro: mesmo layout, só troca os tokens da tabela acima (menu lateral um tom mais escuro que o fundo: #EFE8DC claro / #12110F escuro).

### Tela de Gastos

A tela de Gastos lista todas as transações do mês com busca, filtro por categoria e um ponto único para corrigir o que a IA categorizou com dúvida ([ver no canvas](https://claude.ai/artifact/XkfW7FqaKzKKUgGfrCQByP)). Toda tela é desenhada em claro e escuro.

| Elemento | Celular | Computador |
|---|---|---|
| Cabeçalho | "Gastos" + seletor de mês | "Gastos" + mês + botões "Importar extrato" e "+ Gasto" |
| Busca e filtros | Campo de busca + chips de categoria rolando na horizontal | Busca e chips na mesma linha |
| Total do filtro | "86 gastos · R$ 4.810 saíram" | Painel à direita: total grande, barra segmentada e "maior categoria / maior gasto" |
| Lista | Agrupada por dia, com total do dia; cada linha: cor da categoria, descrição do extrato, categoria e valor | Tabela: Data, Descrição, Categoria, Conta, Valor (R$) |
| Gastos sem categoria certa | Aviso "2 gastos sem categoria certa →" e linha com quadradinho tracejado + "tocar para escolher" | Linha com fundo destacado na tabela + bloco "Para revisar" no painel |
| Lançar na mão | Botão flutuante "+ Gasto" | Botão "+ Gasto" no cabeçalho |

**Bloco "Para revisar" (computador):**

- Título "Para revisar" com o número de pendências num círculo e a linha "A IA chutou a categoria. Confirme ou troque com um clique."
- Cada gasto: descrição e valor, data e conta, e chips de categoria. O palpite da IA vem preenchido com ✓, mais duas alternativas e "outra…".
- Opção "Usar sempre para ‘JOSEMARIA’" (ligada por padrão) cria a regra para as próximas importações.
- Painel com fundo próprio e cantos de 12 px; os itens são separados por linhas finas, sem caixas internas.
- Cor do fundo: Areia, neutro (#EDE6D9 no claro / #24221E no escuro), com o número de pendências em círculo preto no claro e creme no escuro. O destaque das linhas na tabela e o aviso do celular usam a mesma cor.

### Tela de Importar

A tela de Importar mostra, antes de salvar qualquer coisa, exatamente o que o arquivo vai mudar: quantos gastos são novos, quantos já existem e quantos precisam de revisão ([ver no canvas](https://claude.ai/artifact/XkfW7FqaKzKKUgGfrCQByP)).

| Elemento | Celular | Computador |
|---|---|---|
| Cabeçalho | "Importar" + link "Como exportar?" | "Importar" + link "Como exportar do Nubank?" |
| Escolher arquivo | Cartão do arquivo (nome, tipo detectado, nº de linhas) + botão "Trocar" | Área tracejada "Arraste o extrato aqui" (CSV ou OFX) + botão "Escolher arquivo"; depois, o cartão do arquivo |
| Prévia | Três números grandes: novos (verde), já existem (cinza), para revisar; barra com a proporção; frase "nada é contado duas vezes" | Os mesmos três números e barra, com o valor total dos novos |
| Lista | Primeiros 4 novos com data e categoria + "Ver os 24 restantes" | Filtros (Todos, Novos, Já existem, Revisar) + tabela com Data, Descrição, Categoria, Situação, Valor |
| Situação de cada linha | Quadradinho tracejado + "IA não tem certeza" para revisar | Etiquetas: Novo (verde), Já existe (cinza, linha apagada), Revisar (borda tracejada) |
| Aviso | "Esta fatura ainda está aberta. Outubro fica como provisório…" | Igual |
| Ação | Botão fixo "Importar 28 gastos" (tomate) + "Cancelar" | Mesmo botão abaixo da tabela |
| Histórico | Fica para depois (aba Ajustes) | "Últimas importações" na coluna esquerda: arquivo, data, tipo e quantos novos trouxe |

**Regras:**

- Nada é salvo antes de clicar em "Importar"; "Cancelar" descarta a leitura.
- O botão sempre diz quantos gastos vão entrar ("Importar 28 gastos"), nunca só "Confirmar".
- Linhas "já existe" são identificadas pelo hash e nunca entram de novo.
- As 2 para revisar entram com o palpite da IA e aparecem depois no bloco "Para revisar" da tela de Gastos.

### Tela de Ajustes

Os Ajustes concentram o que muda pouco: meta da reserva, categorias com orçamento, regras automáticas, aparência e histórico de importações ([ver no canvas](https://claude.ai/artifact/XkfW7FqaKzKKUgGfrCQByP)).

| Elemento | Celular | Computador |
|---|---|---|
| Meta da reserva | Bloco areia no topo: R$ 22.700, "6 meses de custo fixo (~R$ 3.780/mês)" + Editar | Painel areia à direita com seletor de meses (− 6 +) |
| Categorias e orçamento | Lista: cor, nome, etiqueta fixo/variável, orçamento/mês + "+ Nova categoria" | Tabela: Categoria, Tipo, Orçamento/mês e barra do mês (gasto vs. orçamento) |
| Estouro de orçamento | — | Barra e texto em vermelho com quanto passou (ex.: Delivery 142% — passou R$ 190) |
| Regras automáticas | Linha "38 regras · última: JOSEMARIA → Mercado" → | Lista das últimas regras ("contém IFOOD → Delivery") + "ver todas" |
| Aparência | Seletor Automático / Claro / Escuro | Igual |
| Importações | Linha "8 arquivos · última em 02/11" → | Linha com seta |
| Outros | — | "Exportar meus dados (CSV)" e "Sair" |

**Regras:**

- Só categorias marcadas como **fixo** entram no cálculo da meta (meses × soma dos fixos); mudar o tipo atualiza a meta na hora.
- Etiqueta "fixo" é preenchida (preto/creme); "variável" só contornada.
- A barra do mês usa a cor da categoria até 100%; acima disso fica vermelha.
- Aparência padrão: Automático (segue o tema do celular/computador).

### Tela de Entrar (login)

O Sobra fica na Vercel, então o acesso é protegido por login dentro do próprio app: só o meu e-mail entra, e nenhuma tela ou rota da API abre sem sessão ([ver no canvas](https://claude.ai/artifact/XkfW7FqaKzKKUgGfrCQByP)).

| Elemento | Celular | Computador |
|---|---|---|
| Assinatura visual | Faixa fina no topo com as cores das categorias, na proporção dos gastos | Faixa mais grossa no pé da metade esquerda, com os nomes das categorias |
| Mensagem | "sobra" + "Quanto sobrou este mês?" (64 px, condensada) + uma linha de apoio | Metade esquerda (fundo um tom mais escuro): mesma frase em ~128 px |
| Formulário | Embaixo: "Entrar com Google", "ou", campo de e-mail, "Receber link de acesso" (tomate) | Metade direita, centralizado (máx. 380 px), com título "Entrar" |
| Aviso | "Acesso restrito: só e-mails autorizados conseguem entrar." | Igual |

**Como funciona o acesso:**

**Impacto na stack (Vercel ****+ Supabase ****no lugar do Cloudflare):**

1. **Supabase Auth** com dois métodos: Google e link mágico por e-mail. Sem senha. Cadastro de novos usuários desligado no painel do Supabase.
2. **Lista de e-mails autorizados** na tabela `emails_autorizados` (banco). Um gancho do Supabase Auth impede outro e-mail de criar conta, e o `proxy.ts` desloga e recusa qualquer outro, mesmo com conta Google válida. A tela não revela se um e-mail tem acesso.
3. **Middleware** (`@supabase/ssr`) protege todas as páginas e rotas `/api`; sem sessão, redireciona para esta tela.
4. **API pública fechada:** RLS forçado e nenhuma permissão para as chaves do Supabase; só o servidor lê e escreve, e os dados sensíveis ficam cifrados.
5. **Sessão longa** (refresh token do Supabase) para não pedir login toda vez no celular.
6. **Segredos** só nas variáveis de ambiente da Vercel; `DATABASE_URL` e `DATA_ENCRYPTION_KEY` nunca vão para o navegador.

**E-mail do link mágico:**

| Ambiente | Como o e-mail chega |
|---|---|
| Local (`supabase start`) | Mailpit em `http://localhost:54324`: nada sai da máquina, sem limite por hora |
| Testes (CI) | Mailpit: o Playwright lê o link pela API (`/api/v1/messages`) e conclui o login |
| Produção | E-mail padrão do Supabase: só entrega para membros do time do projeto (no caso, só eu) e com limite baixo por hora; por isso o login principal é o Google |
| Se um dia precisar de mais | SMTP próprio no painel do Supabase (ex.: Resend), sem mudar código |

| Peça | Plano original (Cloudflare) | Agora |
|---|---|---|
| Site + API | Pages + Worker | Next.js na Vercel (páginas + Route Handlers em TypeScript) |
| Login | Cloudflare Access | Supabase Auth + lista de e-mails autorizados |
| Banco | D1 | Supabase Postgres, dados cifrados pelo app |
| IA | Workers AI (binding) | Workers AI via API REST |
| Rotina diária (Fase 5) | Cron Trigger | Vercel Cron Jobs |

## IA: categorização, overview e sugestões

A IA tem duas tarefas pequenas e bem definidas, cada uma com prompt próprio e saída em JSON.

**Tarefa 1 — Categorizar o que as regras não pegaram**

- Entrada: lista de descrições + a lista fixa de categorias.
- Saída: `{"descricao": "...", "categoria": "...", "confianca": 0.0-1.0}` por linha.
- Prompt com 10–20 exemplos reais já categorizados (few-shot). Abaixo de 0,7 de confiança vai para revisão manual.

**Tarefa 2 — Overview e sugestões do mês**

Entrada (exemplo do JSON que a API monta):

```json
{
  "mes": "2026-10",
  "receita": 6200.00,
  "gasto_total": 4810.00,
  "taxa_poupanca": 0.22,
  "por_categoria": [{"nome": "Delivery", "valor": 640.00, "var_mes_anterior": 0.35}],
  "anomalias": ["3 pedidos de delivery acima de R$ 90"],
  "recorrentes": [{"nome": "Netflix", "valor": 44.90}],
  "reserva": {"atual": 11585.55, "meta": 22700.00}
}
```

Saída esperada, em até ~200 palavras:

1. **Resumo do mês** em 2–3 frases (quanto entrou, saiu, sobrou).
2. **Pontos de atenção:** as 3 categorias ou gastos mais gritantes, com o motivo.
3. **Sugestões práticas:** 2–3 ações concretas com economia estimada (ex.: "cortar 2 deliveries por semana ≈ R$ 300/mês").
4. **Reserva:** quantos meses faltam para a meta no ritmo atual.

Regras do prompt: usar só os números do JSON, não inventar valores, tom direto, em português.

**Fine-tune (opcional, Fase 5):** depois de ~500 transações corrigidas por mim, treinar um adaptador LoRA só para a Tarefa 1 (no Colab) e subir no Workers AI. Comparar acurácia com o few-shot antes de adotar.

## Roadmap em fases

Seis fases (0 a 5); cada uma termina com algo que eu já uso de verdade. Estimativas para quem estuda e trabalha ao mesmo tempo (algumas horas por semana).

| Fase | Entrega | Pronto quando… | Estimativa |
|---|---|---|---|
| 0. Protótipo local | Script Python/pandas que lê a fatura do Nubank, categoriza por regras e imprime totais | Os totais batem com a fatura | 1 semana |
| 1. Site básico | Next.js na Vercel + Supabase (banco e login); importar CSV, limpar, salvar, tabela de transações | Importo 1 mês real e vejo tudo certo, só eu acesso | 2 semanas |
| 2. Dashboard | Cards, gastos por categoria, fixo vs. variável, top 10, recorrentes | Respondo "onde mais gasto" só olhando a tela | 2 semanas |
| 3. IA | Categorização pelo SLM + tela de revisão; overview e sugestões do mês | O overview cita só números corretos e as sugestões fazem sentido | 2 semanas |
| 4. Histórico | Evolução mensal, variação vs. mês anterior, orçamento por categoria, progresso da reserva | Tenho 3+ meses importados e comparo mês a mês | 2 semanas |
| 5. Extras (opcional) | Atualização automática com Meu Pluggy + Vercel Cron (gastos entram sozinhos todo dia); depois fine-tune LoRA, OFX de outros bancos, perguntas em linguagem natural (text-to-SQL) | Cada item justificado por uma dor real de uso | Contínuo |

**Checklist para começar:**

- Exportar as faturas do cartão e o extrato da conta dos últimos 3 meses
- Definir a lista final de categorias e quais são fixas
- Criar contas na Vercel, no Supabase e no Cloudflare (só para a API do Workers AI)
- Fazer o protótipo da Fase 0 em Python
- Criar o repositório no GitHub (bom para portfólio)

## Riscos e cuidados

Os maiores riscos são vazar dados financeiros e a IA inventar números; ambos têm solução simples.

| Risco | Cuidado |
|---|---|
| Site acessível por qualquer um | Lista de e-mails no banco + gancho que barra cadastro + `proxy.ts` em todas as rotas + API pública sem acesso às tabelas |
| Vazamento do banco (dump, backup, falha no Supabase) | Dados sensíveis cifrados com AES-256-GCM; a chave fica só na Vercel |
| Chave ou token exposto | Toda chamada à IA e ao banco fica nas API routes (servidor), nunca no navegador; nada de segredo no repositório |
| Dados sensíveis no CSV | Descartar número completo de conta/cartão na limpeza; repo público só com dados fictícios |
| IA inventa ou erra valores | IA recebe só o JSON calculado; prompt proíbe valores fora dele; números da tela vêm do código |
| Gasto contado duas vezes | Marcar pagamento de fatura e transferências entre contas na limpeza |
| Cota grátis do Workers AI | Salvar cada análise em `analises` e só gerar de novo quando importar dados novos |
| Formato do CSV muda | Um adaptador por banco, com teste usando um arquivo de exemplo |
| Projeto grande demais e abandonado | Cada fase entrega algo usável; Fase 5 só se houver necessidade real |

**Próximo passo:** exportar as faturas dos últimos 3 meses e fazer o protótipo da Fase 0.

## Especificação técnica (para o Claude Code)

Esta seção é o contrato de implementação: o Claude Code deve seguir estrutura, banco, rotas e tokens exatamente como abaixo, e as seções de telas acima para o visual.

**Como usar:**

1. Exportar este doc em Markdown e salvar no repositório como `docs/SPEC.md`.
2. Criar o `CLAUDE.md` na raiz com o modelo do fim desta seção.
3. Pedir ao Claude Code uma Parte por vez (seção "Plano de execução", ex.: "implemente somente a Parte 1"), conferindo os critérios de aceite antes de seguir.

### Estrutura de pastas

```text
sobra/                           # tudo em TypeScript (Node.js), exceto o SQL
├─ app/
│  ├─ entrar/page.tsx            # tela de login
│  ├─ auth/callback/route.ts     # retorno do Google / link mágico (Supabase)
│  ├─ (app)/layout.tsx           # menu lateral (desktop) / barra inferior (celular)
│  ├─ (app)/page.tsx             # Mês (dashboard)
│  ├─ (app)/gastos/page.tsx
│  ├─ (app)/importar/page.tsx
│  ├─ (app)/ajustes/page.tsx
│  └─ api/                       # backend: rotas da tabela "Rotas da API" (route.ts)
├─ components/
│  ├─ SegmentedBar.tsx           # barra única dividida por categoria
│  ├─ ReserveBlocks.tsx          # 10 blocos da reserva
│  ├─ CategoryDot.tsx, CategoryChip.tsx
│  ├─ ReviewPanel.tsx            # bloco "Para revisar" (fundo areia)
│  ├─ MonthPicker.tsx, SideNav.tsx, BottomNav.tsx
│  └─ TransactionTable.tsx, TransactionList.tsx
├─ lib/
│  ├─ parse/nubank-csv.ts, parse/ofx.ts
│  ├─ parse/normalize.ts         # descrição, valor em centavos, datas
│  ├─ parse/hash.ts              # chave de deduplicação (id do banco, ou data|descrição|valor|conta|ordem) → HMAC no servidor
│  ├─ regras.ts                  # regras (cifradas) + regras iniciais; categorização por palavra inteira
│  ├─ importar.ts                # prévia e importação (recalcula tudo no servidor)
│  ├─ transacoes.ts              # listar/filtrar (decifrado no servidor), + Gasto, excluir
│  ├─ categorize.ts              # (Parte 4) regras primeiro, depois IA em lote
│  ├─ metrics.ts                 # totais, variação, anomalias, recorrentes, reserva
│  ├─ ai.ts                      # cliente Workers AI (REST), trocável
│  ├─ crypto.ts                  # AES-256-GCM + HMAC (seção Segurança dos dados)
│  ├─ db.ts                      # conexão postgres do usuário sobra_app (só servidor)
│  ├─ allowlist.ts               # confere emails_autorizados
│  ├─ supabase/server.ts         # cliente do Supabase (só login) para rotas e server components
│  ├─ supabase/client.ts         # cliente do Supabase para o navegador (só chave anon)
│  ├─ types.ts                   # Transacao, Categoria, Regra… (gerados do Supabase)
│  └─ format.ts                  # moeda e datas pt-BR
├─ proxy.ts                      # sessão Supabase + emails_autorizados; libera só /entrar e /auth
├─ supabase/migrations/0001_init.sql  # tabelas, colunas cifradas, permissões e gancho de cadastro
├─ supabase/seed.sql             # categorias, contas e configurações iniciais
├─ tests/fixtures/nubank-exemplo.csv
├─ tests/parse.test.ts, tests/metrics.test.ts
├─ docs/SPEC.md
└─ CLAUDE.md
```

### Convenções

- **Dinheiro em centavos** (inteiro) no banco e no código; gasto negativo, entrada positiva. Formatar só na tela (`Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`).
- **Datas** como `date` (AAAA-MM-DD); mês como `AAAA-MM`; fuso America/Sao_Paulo.
- **Descrição:** guardar a original e uma normalizada (maiúsculas, sem `*`, sem códigos e espaços duplos); regras comparam com a normalizada.
- **Nenhum número da tela vem da IA:** tudo sai de `lib/metrics.ts`; a IA só recebe o JSON do resumo.
- **Pagamento de fatura e transferências entre contas** marcados com `ignorar_no_total = true`.
- **Textos da interface em português**, código e nomes de arquivo em inglês ou português sem acento.
- **Toda tela em claro e escuro** (classe `dark` no `<html>`, padrão: seguir o sistema).

### Banco de dados (Postgres)

Oito tabelas no Supabase; os usuários ficam no próprio Supabase Auth (`auth.users`). **A fonte da verdade é `supabase/migrations/0001_init.sql`**; os tipos TypeScript saem com `npm run db:types`.

| Tabela | Em claro | Cifrado (sufixo `_cifrado`) | HMAC (`_hash`) |
|---|---|---|---|
| `categorias` | nome, cor, tipo, ordem | orçamento | — |
| `contas` | nome, tipo | — | — |
| `importacoes` | conta, formato, nº de linhas, fatura aberta, data | nome do arquivo | — |
| `transacoes` | data, conta, categoria, origem, confiança, revisar, ignorar no total | descrição original, descrição normalizada, valor | `hash` (deduplicação) |
| `regras` | categoria | padrão | `padrao_hash` (único) |
| `analises` | mês, provisório | resumo JSON, texto da IA | — |
| `configuracoes` | chave | valor | — |
| `emails_autorizados` | e-mail | — | — |

**Dados iniciais (seed):** as categorias da seção Dados com as cores da Identidade visual; contas "Nubank cartão" e "Nubank conta"; as chaves de `configuracoes` (o app grava `meses_reserva = 6` cifrado na primeira vez). `emails_autorizados` começa vazia: nenhum e-mail real no repositório.

### Segurança dos dados

Os dados são financeiros e reais, então o banco é tratado como um lugar que **pode vazar**: quem tiver acesso a ele (dump, backup, falha de configuração, senha vazada) não pode conseguir ler os gastos.

1. **Criptografia no app (AES-256-GCM).** `lib/crypto.ts` cifra antes de gravar e decifra depois de ler. Uma chave mestra de 32 bytes (`DATA_ENCRYPTION_KEY`, só na Vercel) gera por HKDF uma chave de cifra e uma de HMAC. Formato `v1.<iv>.<dados>.<tag>`. Cada valor é amarrado à sua coluna (AAD), então copiar um valor cifrado para outra coluna não funciona.
2. **Ficam em claro só data, categoria e marcações**, para filtrar por mês no banco. Busca, totais, regras e métricas rodam no servidor sobre os dados decifrados.
3. **API pública fechada.** RLS forçado em todas as tabelas, sem permissão para `anon`, `authenticated` ou `service_role`: as chaves do Supabase não leem nada. Só o servidor acessa, com o usuário `sobra_app`, que lê e escreve nas tabelas do app, só lê `emails_autorizados` e não pode alterar a estrutura.
4. **Acesso:** `emails_autorizados` (gerenciada só pelo SQL Editor) + gancho `before_user_created` que recusa criar conta para outro e-mail + `proxy.ts` em toda requisição. A tela de login responde igual para qualquer e-mail.
5. **Chave:** gerada com `npm run gerar-chave`, guardada também num gerenciador de senhas. **Sem ela os dados não voltam.** Trocar de chave = nova versão (`v2`) e recifrar.
6. **Contas:** verificação em duas etapas no GitHub, na Vercel, no Supabase e no Google.

### Rotas da API

Todas exigem sessão (exceto `/auth/callback` e `/api/sync`, que usa `CRON_SECRET`) e respondem JSON.

| Método e rota | O que faz | Fase |
|---|---|---|
| `POST /api/importar/previa` | Recebe as transações já limpas pelo navegador e devolve novos / já existem / para revisar, **sem salvar** | 1 |
| `POST /api/importar` | Salva só as novas, categoriza (regras e depois IA em lote) e registra a importação | 1 (IA na 3) |
| `GET /api/transacoes?mes=&categoria=&busca=` | Lista para a tela de Gastos | 1 |
| `POST /api/transacoes` | "+ Gasto" lançado na mão | 1 |
| `PATCH /api/transacoes/:id` | Troca categoria; com `criarRegra: true` cria a regra e reaplica nas sem revisão | 3 |
| `DELETE /api/transacoes/:id` | Exclui uma transação | 1 |
| `GET /api/resumo?mes=` | Números do dashboard (calculados em `lib/metrics.ts`) | 2 |
| `POST /api/analise?mes=` | Gera ou regenera o overview da IA e salva em `analises` | 3 |
| `GET` / `POST` / `PATCH /api/categorias` | Categorias, tipo e orçamento | 1 (orçamento na 4) |
| `GET` / `DELETE /api/regras` | Lista e remove regras | 3 |
| `GET` / `PATCH /api/configuracoes` | Meses da reserva, valor atual da reserva | 2 |
| `GET /api/exportar` | CSV com todas as transações | 4 |
| `GET /api/sync` | Chamada pelo Vercel Cron: busca no Meu Pluggy e roda o pipeline | 5 |

### Variáveis de ambiente

Todas só na Vercel (e em `.env.local`, fora do git). Criar um `.env.example` com os nomes e valores vazios.

| Variável | Para quê | Fase |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Endereço do projeto Supabase | 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave pública, só para o login (não acessa nenhuma tabela) | 1 |
| `DATABASE_URL` | Conexão do usuário `sobra_app` (pooler do Supabase, porta 6543); só no servidor | 1 |
| `DATA_ENCRYPTION_KEY` | Chave mestra da criptografia (32 bytes em base64); só no servidor | 1 |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | Chamar o Workers AI pela API REST | 3 |
| `AI_MODEL` | Modelo usado (ex.: um Llama 3.x 8B instruct do catálogo do Workers AI) | 3 |
| `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` | Meu Pluggy | 5 |
| `CRON_SECRET` | Protege `/api/sync` | 5 |

O login com Google é configurado no painel do Supabase (Authentication → Providers), não em variáveis do app.

### Tokens de design (CSS)

Em `app/globals.css`, ligados ao Tailwind por `theme.extend.colors` (ex.: `bg-[var(--bg)]` ou nomes como `bg-fundo`). A fonte é Archivo via `next/font/google` com o eixo de largura (`wdth` 62–125).

```css
:root {
  --bg: #F6F1E8;      --fg: #1A1916;      --muted: #5E584D;
  --rule: #DDD5C6;    --field: #EDE6D9;   --side: #EFE8DC;
  --empty: #E4DCCD;   --positive: #3F6E3E; --over: #B13A21;
  --review-bg: #EDE6D9; --review-line: #DCD2C0;   /* bloco Para revisar (Areia) */
  --cta: #C8452A;     --cta-fg: #FFFFFF;
  --cat-moradia: #C8452A;   --cat-mercado: #E9A93B;  --cat-familia: #2E5EAA;
  --cat-delivery: #8E4162;  --cat-transporte: #4E7D4D; --cat-outros: #A39A8A;
}
.dark {
  --bg: #1A1916;      --fg: #F3EEE4;      --muted: #ADA698;
  --rule: #38352F;    --field: #24221E;   --side: #12110F;
  --empty: #38352F;   --positive: #8FC48D; --over: #E06A4E;
  --review-bg: #24221E; --review-line: #3A3731;
  --cat-outros: #6E685D;
}
```

**Tipografia:** números grandes em Archivo 900 condensada (`font-stretch: 75%`); logo "sobra" em 900 larga (`125%`); texto em 400–700 normal; sempre `tabular-nums` em valores. **Medidas:** área de toque mínima de 44 px; cantos de 6–8 px em botões e campos, 12 px em painéis, 999 px em chips.

### Critérios de aceite por fase

- **Fase 1:** migration com RLS aplicada; login só aceita e-mails de `emails_autorizados`; as chaves do Supabase não leem nenhuma tabela; dados sensíveis gravados cifrados; sem sessão, toda página e `/api` redireciona ou retorna 401; importar a fatura do Nubank duas vezes não duplica nada; a soma dos gastos bate com o total da fatura.
- **Fase 2:** Dashboard mostra sobra, barra segmentada, reserva em blocos e top gastos com os mesmos números de `/api/resumo`; claro e escuro funcionam; layout correto em 390 px e 1440 px.
- **Fase 3:** transações sem regra são categorizadas pela IA; confiança abaixo de 0,7 vai para "Para revisar"; corrigir com "Usar sempre" cria a regra; o overview cita só números presentes no JSON.
- **Fase 4:** 3 ou mais meses comparados; orçamento por categoria com barra vermelha acima de 100%; meta da reserva recalculada ao mudar fixo/variável; exportar CSV funciona.
- **Fase 5:** Vercel Cron chama `/api/sync` uma vez por dia e os gastos do dia anterior aparecem sem importar nada; import manual continua funcionando.
- **Sempre:** testes de parsing e de métricas passam (`vitest`); nenhum segredo no repositório.

### Testes e validação a cada atualização

Toda mudança de código passa pela mesma bateria de verificações antes de chegar ao ar: na minha máquina antes do commit, no GitHub a cada push e no preview da Vercel antes de ir para produção.

| Camada | O que testa | Ferramenta | Exemplos obrigatórios |
|---|---|---|---|
| Tipos e estilo | Código compila e segue o padrão | `tsc --noEmit` + ESLint | Nenhum `any` solto nas funções de dinheiro |
| Unitários | Funções puras de `lib/` | Vitest | Parsing do CSV/OFX, valores em centavos, hash, normalização, regras, `metrics.ts` (totais, variação, anomalias, reserva) |
| Integração | Rotas da API com banco de teste | Vitest + Supabase local (`supabase start`) | Importar o mesmo arquivo 2x não duplica; soma salva = soma do arquivo; rota sem sessão devolve 401 |
| IA (sem chamar a IA) | Tratamento das respostas do modelo | Vitest com respostas simuladas | JSON inválido, cota esgotada, número inventado no resumo → cai no fallback sem quebrar a importação |
| Ponta a ponta | Fluxos principais no navegador | Playwright (celular 390 px e desktop 1440 px) | Entrar → importar fixture → ver gastos → corrigir categoria → ver dashboard; tema claro e escuro |
| Build | O app sobe | `next build` | Build sem erro nem aviso de variável faltando |

**Quando roda:**

1. **Antes de cada commit (local):** `npm run check` = tipos + lint + testes unitários. O Claude Code deve rodar isso ao fim de toda tarefa e só commitar se passar.
2. **A cada push e pull request (GitHub Actions):** `.github/workflows/ci.yml` roda tipos, lint, unitários, integração (com Supabase local), Playwright e build. Se falhar, não faz merge.
3. **Preview da Vercel:** cada pull request ganha uma URL de preview; confiro a tela no celular antes de juntar na `main`.
4. **Produção:** só a `main` vai para o ar, e só com o CI verde.

**Regras:**

- Bug encontrado vira teste antes da correção (o teste falha, a correção faz passar).
- Fixtures só com dados fictícios ou alterados: nenhum extrato real no repositório.
- Testes nunca chamam a IA de verdade nem o banco de produção; a IA é simulada e o banco é o Supabase local.
- Cobertura mínima de 80% em `lib/parse` e `lib/metrics` (onde mora o dinheiro); o resto sem meta rígida.

**Scripts no `package.json`:** `check` (tipos + lint + unitários), `test` (unitários), `test:int` (integração), `test:e2e` (Playwright), `ci` (tudo, na ordem do GitHub Actions).

### Modelo de CLAUDE.md

```markdown
# Sobra

App pessoal de controle de gastos. A especificação completa está em docs/SPEC.md — leia antes de qualquer tarefa.

## Stack
- Linguagem: TypeScript no frontend e no backend (Node.js). SQL só em supabase/migrations.
- Next.js (App Router) na Vercel; backend = Route Handlers em app/api/*/route.ts.
- Supabase: Auth (Google e código por e-mail) via @supabase/ssr; banco Postgres acessado só pelo servidor (lib/db.ts, usuário sobra_app).
- Tailwind, Recharts, Papaparse. IA: Cloudflare Workers AI via API REST (lib/ai.ts).
- Testes: Vitest (unitários e integração com Supabase local), Playwright (e2e), GitHub Actions (CI).

## Regras
- Dinheiro sempre em centavos (inteiro); gasto negativo.
- Nenhum número exibido vem da IA: tudo de lib/metrics.ts. A IA só recebe o JSON do resumo.
- Dados sensíveis SEMPRE cifrados com lib/crypto.ts antes de gravar (colunas *_cifrado); nunca gravar texto puro, nunca logar dados decifrados.
- DATABASE_URL, DATA_ENCRYPTION_KEY e chamadas à IA só no servidor. No navegador, só a chave anon (que não lê nenhuma tabela).
- Nunca criar política/GRANT que abra tabela para anon, authenticated ou service_role.
- proxy.ts exige sessão e e-mail em emails_autorizados (banco) em tudo, exceto /entrar e /auth.
- Toda tela em claro e escuro, usando os tokens CSS da SPEC. Interface em português.
- Mobile-first: testar em 390 px e 1440 px.
- Implementar SOMENTE a Parte pedida (seção "Plano de execução" da SPEC). Nada das Partes seguintes.
- Mostrar o plano antes de codar; ao terminar, conferir o "Pronto quando" da Parte, commitar e PARAR.
- Seguir as imagens de docs/design/ citadas em "Telas de referência" da Parte.

## Testes (obrigatório)
- Toda função nova em lib/ ganha teste no mesmo commit.
- Bug corrigido = teste que reproduz o bug antes da correção.
- Ao terminar qualquer tarefa: rodar `npm run check`; só commitar se passar.
- Testes nunca chamam a IA real nem o banco de produção (IA simulada, Supabase local).
- Nenhum extrato real em tests/fixtures.

## Comandos
- npm run docker (Supabase local + app em Docker, hot reload) | npm run docker:prod (imagem de produção)
- npm run dev | npm run check | npm run test | npm run test:int | npm run test:e2e | npm run ci
- npx supabase start (banco local para testes)
- npx supabase db push (aplica migrations) | npx supabase gen types typescript (gera lib/types)

## Notas do ambiente (decididas na Parte 1)
- Node 24 (`.nvmrc`). Vitest 5 não roda no Node 20: use `nvm use` antes dos comandos.
- Next.js 16: o "middleware.ts" da SPEC é o `proxy.ts` (mesma função, nome novo). Leia `node_modules/next/dist/docs/` antes de usar APIs do Next (ver AGENTS.md).
- `cacheComponents` ligado: página que lê cookies/searchParams precisa de `<Suspense>`.
- Supabase local nas portas 554xx (API 55421, banco 55422, Studio 55423, Mailpit 55424) para não colidir com outros projetos.
- Testes de integração e e2e usam o banco `sobra_teste` (recriado a cada rodada pelo global setup); nunca truncar o banco do app.
- Fatura do Nubank: valor entre aspas no formato BR ("1.234,56", "- 3.120,45"); compra vem positiva e vira gasto negativo; "Pagamento recebido" = ignorar_no_total.
- Métricas (lib/metrics.ts): entrou = positivos da CONTA; estorno no cartão abate gasto; ignorar_no_total fora de tudo. Mês = transacoes.mes_referencia (cartão: mês do vencimento da fatura), nunca o mês de transacoes.data. Migrations novas sempre em arquivo novo (0002, 0003…): o banco local tem dados reais.
- Fora dos totais (ignorar_no_total): pagamento de fatura e movimentos de investimento (Aplicação/Resgate RDB, caixinha) — lib/parse/normalize.ts ehMovimentoInvestimento. Reimportar corrige linhas antigas sem tirar a categoria escolhida.
- Aba Gastos tem 3 visões (lib/visoes.ts): gastos (só saídas; filtro cartão/conta), entradas, extrato da conta. Reserva automática: guardado = ponto de partida + aplicações − resgates depois da data dele (lib/configuracoes.ts).
- IA (Parte 4): lib/ai.ts (Workers AI), lib/privacidade.ts (o que pode sair: nunca Pix para pessoas), lib/categorize.ts, lib/dica.ts (números conferidos contra o resumo). Testes nunca chamam IA real: e2e usa tests/e2e/ia-falsa.mjs.
- Gasto fixo: categoria fixa OU marcado pela descrição (lib/fixos.ts, tabela fixos, padrão cifrado; conferido na leitura, vale para os iguais e os próximos). Entra no fixo vs. variável e na meta da reserva (metrics.ehFixo).
- Telas abrem no mês de hoje (hojeSP); ?mes= escolhe outro. Trocar de mês recria a tela (components/ChaveDoMes.tsx, key = mês): animações do zero e nenhum estado do mês anterior. Menu lateral recolhível pelo botão « ao lado do logo (faixa só com ícones) — <html data-menu="fechado">, variante Tailwind menu-fechado; Ajustes e Sair no pé.
- Cache do Turbopack (modo dev/Docker) não percebe troca de `@custom-variant` no globals.css: depois de mudar uma variante, `docker compose stop app && rm -rf .next/dev && docker compose up -d app`.
- Movimento: globals.css (animar-entrada no app/(app)/template.tsx, diálogos com @starting-style, linha da aba com scale-x); barras crescem em cascata, o próximo pedaço só quando o anterior termina, a barra toda em ~1,8 s (.cascata-x/-y + components/cascata.ts com --i e --dur: SegmentedBar, Onde está, blocos e gráfico da Reserva, sobra por mês, orçamentos); números grandes contam até o valor (components/NumeroAnimado.tsx: useContagem; abertura de 0, depois do valor antigo ao novo; o valor final continua vindo do servidor); no Mês a legenda acende quando o pedaço dela termina (.cascata-acender) e mouse/toque destaca o par barra↔legenda; respostas a ações (.sair/.recolher com data-saindo antes do router.refresh, .pop na cor da categoria trocada, contador do Para revisar, transições de altura/largura em blocos, gráfico e orçamentos, ✓ .desenhar no Importar); detalhes (nome do mês entra do lado da seta via <html data-direcao-mes>, .pulso-unico na meta batida, faixa "Conexão de volta"); tudo some com prefers-reduced-motion (inclusive atrasos).
- Offline: components/SemConexao.tsx + public/sw.js (cacheia SÓ /offline.html, nunca dados).
- Sugerir orçamentos (Ajustes): valores do código em lib/orcamento.ts (fixa = maior mês; variável = média, nunca abaixo dos fixos marcados; até 3 meses antes do mês de hoje; R$ 10 em R$ 10). A IA só escreve o motivo (lib/sugestao-orcamento.ts, números conferidos). Nada grava até aplicar.
- Tela Reserva (/reserva): onde está o dinheiro em reserva_posicoes (migration 0007; nome, instituição e valores cifrados; aporte/ajuste/"marcar como aplicado" somam no servidor em transação com a linha travada, lib/reserva-db.ts). Cálculos puros em lib/reserva.ts (também no simulador do navegador); meta = a mesma da aba Mês; ritmo = média da sobra dos 3 últimos meses fechados. Com a 1ª aplicação, o guardado do app passa a ser a soma delas (configuracoes.usaPosicoes; PATCH reservaAtualCentavos → 409); a aplicação que "recebe o extrato" soma Aplicações e subtrai Resgates da conta depois de extrato_desde. A reserva automática antiga vira a aplicação "Reserva" na 1ª visita. A meta se edita na própria tela, em "Editar meta" (components/reserva/EditarMeta.tsx): valor escrito em reais (configuracoes.meta_reserva_centavos, cifrado; vale no app todo via metrics.reserva) ou automático = meses × custo fixo médio; os meses também definem quantos blocos aparecem. Ajustes não tem mais esse painel. Celular: aba Reserva na barra de baixo (5 abas); computador: item Reserva no menu lateral. Toda tela precisa ser alcançável pelo menu nos dois tamanhos, mesmo com o banco vazio.
- Animação de entrada da página (animar-entrada) usa fill "backwards": um transform preso no fim prenderia o position: fixed dos filhos (ex.: botão "Registrar aporte" do celular).
- Cada categoria tem cor única (índice categorias_cor_unica); paleta em lib/cores.ts, igual à migration 0004.
- Tipos do banco: `npm run db:types` depois de mudar migrations. Banco local do zero: `npm run db:reset`.
- Login por e-mail = código de 6 dígitos (verifyOtp) + link de reserva; template em supabase/templates/magic_link.html.
- Deploy e configuração do login: docs/DEPLOY.md.
```

## Referências visuais

As imagens abaixo são o visual de cada tela no estilo Feira, sempre em claro e escuro. Os mesmos arquivos ficam no repositório em `docs/design/` com os nomes indicados, e cada Parte do plano diz quais seguir. Dados nas imagens são de exemplo.

### Mês (Dashboard) — `mes-celular.png` e `mes-computador.png`

Celular à esquerda claro, à direita escuro; no computador, claro em cima e escuro embaixo.

![Mês — celular, claro e escuro (mes-celular.png)](design/mes-celular.png)

![Mês — computador, claro e escuro (mes-computador.png)](design/mes-computador.png)

### Gastos — `gastos-celular.png` e `gastos-computador.png`

Inclui o aviso "revisar" no celular e o bloco Para revisar (fundo Areia) no computador.

![Gastos — celular, claro e escuro (gastos-celular.png)](design/gastos-celular.png)

![Gastos — computador, claro e escuro (gastos-computador.png)](design/gastos-computador.png)

### Importar — `importar-celular.png` e `importar-computador.png`

Prévia com novos / já existem / para revisar antes de salvar.

![Importar — celular, claro e escuro (importar-celular.png)](design/importar-celular.png)

![Importar — computador, claro e escuro (importar-computador.png)](design/importar-computador.png)

### Ajustes — `ajustes-celular.png` e `ajustes-computador.png`

Meta da reserva, categorias com tipo e orçamento, regras e aparência.

![Ajustes — celular, claro e escuro (ajustes-celular.png)](design/ajustes-celular.png)

![Ajustes — computador, claro e escuro (ajustes-computador.png)](design/ajustes-computador.png)

### Entrar (login) — `entrar-celular.png` e `entrar-computador.png`

Google ou link mágico; acesso restrito ao meu e-mail.

![Entrar — celular, claro e escuro (entrar-celular.png)](design/entrar-celular.png)

![Entrar — computador, claro e escuro (entrar-computador.png)](design/entrar-computador.png)

## Plano de execução no Claude Code (por Partes)

O Sobra é construído em 7 Partes, **uma Parte por sessão do Claude Code**. Cada Parte tem escopo fechado: o que fazer, o que **não** fazer, as telas de referência e quando parar.

| Parte | Entrega | Fase do roadmap | Depende de |
|---|---|---|---|
| Parte 0 | Contas, repositório e arquivos (eu, sem Claude Code) | — | — |
| Parte 1 | Fundação: projeto, CI, banco, login e deploy | Fase 1 | Parte 0 |
| Parte 2 | Importar extrato e tela de Gastos básica | Fase 1 | Parte 1 |
| Parte 3 | Dashboard (aba Mês) | Fase 2 | Parte 2 |
| Parte 4 | IA: categorização, Para revisar e resumo do mês | Fase 3 | Parte 3 |
| Parte 5 | Ajustes, histórico e acabamento | Fase 4 | Parte 4 |
| Parte 6 | Atualização automática (opcional) | Fase 5 | Parte 5 |

### Regras para o Claude Code (valem para todas as Partes)

1. **Implementar somente a Parte pedida.** Não adiantar nada das Partes seguintes, mesmo que pareça fácil ou “já que está ali”.
2. Começar lendo o `CLAUDE.md`, a Parte pedida e as seções da SPEC citadas nela; seguir as imagens de `docs/design/` citadas em “Telas de referência”.
3. Mostrar o plano antes de escrever código e esperar aprovação.
4. Ao terminar: `npm run check` verde, conferir o “Pronto quando”, fazer commit `parte-N: <resumo>` e **parar**, resumindo o que foi feito e o que fica para a próxima Parte.

**Pedido padrão (trocar o número):**

```text
Leia o CLAUDE.md e a seção "Parte 2" do docs/SPEC.md.
Implemente SOMENTE a Parte 2. Não faça nada das Partes seguintes.
Mostre o plano antes de começar e pare quando o "Pronto quando" estiver ok.
```

Dentro de uma Parte, dá para pedir uma etapa por vez (ex.: “faça só a etapa 2.1”) se a sessão ficar longa. Entre Partes: commit e `/clear`.

### Parte 0 — Preparação (eu, sem Claude Code)

- **0.1 Contas:** Vercel, Supabase (criar o projeto) e Cloudflare (só para o token do Workers AI).
- **0.2 Repositório:** criar o repo `sobra` no GitHub; salvar este doc como `docs/SPEC.md`, as imagens das telas em `docs/design/` (nomes na seção Referências visuais) e o `CLAUDE.md` na raiz.
- **0.3 Dados de teste:** exportar 3 meses de fatura e extrato do Nubank; copiar um CSV **com nomes e valores alterados** para `tests/fixtures/nubank-exemplo.csv`.

**Pronto quando:** o repo tem `docs/SPEC.md`, `docs/design/*.png`, `CLAUDE.md` e a fixture.

### Parte 1 — Fundação: projeto, CI, banco, login e deploy

**Objetivo:** um app vazio no ar, protegido por login, com banco e testes funcionando.

- **1.1 Projeto base.** “Crie o projeto Next.js (App Router, TypeScript, Tailwind, Vitest, Playwright, ESLint) com a estrutura de pastas da SPEC. Configure a fonte Archivo, os tokens CSS de claro e escuro e o layout `(app)` com menu lateral no desktop e barra inferior no celular, com as 4 abas vazias. Crie os scripts `check`, `test`, `test:int`, `test:e2e` e `ci` e o GitHub Actions da seção Testes.”
- **1.2 Banco.** “Crie `supabase/migrations/0001_init.sql` com as tabelas e o RLS da SPEC, o `seed.sql`, os tipos em `lib/types.ts` e os clientes em `lib/supabase/`.”
- **1.3 Login.** “Implemente a tela /entrar conforme a seção Tela de Entrar e as imagens `entrar-*`, a rota `/auth/callback` e o `proxy.ts` (antigo `middleware.ts`) com `emails_autorizados`. Em local e nos testes, o link mágico é lido no Mailpit (localhost:54324); o e2e de login usa a API do Mailpit.”
- **1.4 Deploy.** “Prepare o deploy na Vercel: `.env.example`, instruções das variáveis e URL de retorno do login no Supabase (Google no painel; e-mail padrão do Supabase em produção).”

**Não fazer nesta Parte:** leitura de extrato, importação, telas com dados, métricas, IA.

**Telas de referência:** `entrar-celular.png`, `entrar-computador.png` (e o menu/barra das outras imagens só como layout).

**Pronto quando:** CI verde no GitHub; tabelas no Supabase sem acesso pela API pública e dados cifrados; só o meu e-mail entra (outro é recusado); sem sessão tudo volta para /entrar e `/api` responde 401; site no ar na Vercel e login funcionando no celular. **Pare aqui.**

### Parte 2 — Importar extrato e Gastos básicos

**Objetivo:** colocar meus gastos reais no banco, sem duplicar, e conseguir vê-los.

- **2.1 Leitura do extrato.** “Implemente `lib/parse` (CSV do Nubank, OFX, normalização, centavos, hash) com testes usando a fixture.”
- **2.2 Tela de Importar.** “Implemente a tela Importar (celular e computador, claro e escuro) conforme as imagens `importar-*` e as rotas `POST /api/importar/previa` e `POST /api/importar`, com categorização **só por regras**.”
- **2.3 Tela de Gastos básica.** “Implemente a tela Gastos conforme as imagens `gastos-*`: busca, filtros, lista por dia no celular, tabela no computador, `+ Gasto` e exclusão, com `GET/POST/DELETE /api/transacoes`. O bloco Para revisar fica só como espaço vazio.”

**Não fazer nesta Parte:** chamada à IA, bloco Para revisar funcional, dashboard, orçamento.

**Telas de referência:** `importar-celular.png`, `importar-computador.png`, `gastos-celular.png`, `gastos-computador.png`.

**Pronto quando:** testes de parsing passam; a soma importada bate com a fatura; importar o mesmo arquivo 2x não duplica; vejo, filtro e lanço gastos na mão. **Pare aqui.**

### Parte 3 — Dashboard (aba Mês)

**Objetivo:** abrir o app e ver quanto sobrou e para onde foi o dinheiro.

- **3.1 Métricas.** “Implemente `lib/metrics.ts` (totais, fixo vs. variável, variação vs. mês anterior, anomalias, recorrentes, reserva) com testes, e `GET /api/resumo`.”
- **3.2 Dashboard.** “Implemente a aba Mês conforme as imagens `mes-*`: sobra em destaque, barra segmentada com legenda, reserva em 10 blocos e maiores gastos. A área da dica fica vazia por enquanto.”

**Não fazer nesta Parte:** texto da IA, gráfico de histórico de 6 meses, Ajustes.

**Telas de referência:** `mes-celular.png`, `mes-computador.png`.

**Pronto quando:** testes de métricas passam; os números conferem com uma conta à mão; a tela bate com as imagens em 390 px e 1440 px, claro e escuro. **Pare aqui.**

### Parte 4 — IA

**Objetivo:** categorização automática e resumo do mês, sem nunca inventar número.

- **4.1 Cliente de IA e categorização.** “Implemente `lib/ai.ts` (Workers AI via REST, `AI_MODEL`, saída em JSON schema) e a Tarefa 1 da seção IA em `lib/categorize.ts`: regras, cache, lote para a IA, confiança; abaixo de 0,7 marca `precisa_revisao`. Se a IA falhar, o gasto entra como Outros + revisar, sem travar a importação. Testes com respostas simuladas.”
- **4.2 Para revisar e regras.** “Implemente o bloco Para revisar (fundo Areia) e o aviso no celular conforme as imagens `gastos-*`, com chips, palpite marcado e ‘Usar sempre para’, usando `PATCH /api/transacoes/:id` e `/api/regras`.”
- **4.3 Resumo do mês.** “Implemente a Tarefa 2 da seção IA: `POST /api/analise` com checagem de número inventado e fallback, salvando em `analises`; o Dashboard mostra a dica.”

**Não fazer nesta Parte:** Ajustes, orçamento, fine-tune, Meu Pluggy.

**Telas de referência:** `gastos-celular.png`, `gastos-computador.png`, `mes-celular.png`.

**Pronto quando:** importar um mês deixa quase tudo categorizado; ‘Usar sempre’ cria regra e a próxima importação acerta; o resumo cita só números do JSON; com a IA desligada tudo continua funcionando. **Pare aqui.**

### Parte 5 — Ajustes, histórico e acabamento

**Objetivo:** configurar categorias, orçamento e reserva, e comparar meses.

- **5.1 Ajustes.** “Implemente a tela Ajustes conforme as imagens `ajustes-*`: meta da reserva com meses, categorias com tipo e orçamento, regras, aparência e importações, com `/api/categorias` e `/api/configuracoes`.”
- **5.2 Histórico.** “Adicione ao Dashboard o gráfico ‘Quanto sobrou por mês’ (6 meses) e a comparação com o mês anterior; barra de orçamento vermelha acima de 100%.”
- **5.3 Exportar e acabamento.** “Implemente `GET /api/exportar` (CSV), o manifest de PWA e a revisão de acessibilidade (toque de 44 px, contraste, labels).”

**Não fazer nesta Parte:** sincronização automática, fine-tune.

**Telas de referência:** `ajustes-celular.png`, `ajustes-computador.png`, `mes-computador.png`.

**Pronto quando:** mudar fixo/variável recalcula a meta na hora; com 3+ meses os gráficos batem com `/api/resumo`; o Sobra abre como app no celular; o CSV exportado abre no Excel. **Pare aqui.**

**Como a Parte 5 foi feita (12/11/2026):** a IA (Parte 4) ficou para depois, então a **troca manual de categoria com "usar sempre"** (`PATCH /api/transacoes/:id`, `GET/DELETE /api/regras`) entrou aqui; quando a IA vier, ela só preenche o palpite no mesmo bloco "Para revisar". O gráfico "Quanto sobrou por mês" é feito em HTML/CSS (sem Recharts). A aparência fica no `localStorage` do aparelho (`sobra-tema`). Orçamentos são gravados cifrados. O CSV usa `;`, vírgula decimal e BOM (abre no Excel em português) e protege contra fórmula (CSV injection). A acessibilidade é verificada com axe nos testes ponta a ponta.

**Como a Parte 4 foi feita (13/11/2026):** Cloudflare Workers AI pela API REST (`lib/ai.ts`, modelo `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (o 8B errava com 100% de certeza, ex.: posto → Mercado), saída em JSON schema). **Privacidade:** `lib/privacidade.ts` decide o que sai do servidor — só descrições de estabelecimento e o resumo agregado; Pix/transferências para pessoas nunca vão. **Categorização:** depois de gravar a importação (fora da transação), em lotes de 25, com até 15 exemplos seus; confiança < 0,7 fica como palpite em "Para revisar" (✓ confirma com um clique e cria a regra; "outra…" troca). **Dica:** `POST /api/analise` manda só o resumo; cada número do texto é conferido contra ele (até R$ 1 de arredondamento; contagens até 12); se a IA inventar número ou falhar, aparece a dica do app. Guardada cifrada em `analises` e reaproveitada até o resumo mudar. Nos testes a IA é sempre simulada (fetch simulado na integração; servidor "IA falsa" no e2e).

### Parte 6 — Atualização automática (opcional)

**Objetivo:** os gastos entram sozinhos todo dia.

- **6.1 Meu Pluggy.** “Implemente `GET /api/sync` protegida por `CRON_SECRET`: busca transações novas no Meu Pluggy e passa pelo mesmo pipeline do import.”
- **6.2 Rotina diária.** “Configure o Vercel Cron para chamar `/api/sync` uma vez por dia e mostre nos Ajustes a data da última sincronização.”

**Não fazer nesta Parte:** mudar o import manual (continua como plano B).

**Pronto quando:** de manhã os gastos de ontem já estão no app, sem duplicar; o import manual continua funcionando. **Fim.**

