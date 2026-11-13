-- IA (Parte 4): alternativas sugeridas para gastos com palpite de baixa confiança.
-- Ids de categoria (não são dado sensível). O palpite principal fica em transacoes.categoria_id,
-- com origem_categoria = 'ia', confianca_ia e precisa_revisao = true quando confiança < 0,7.
alter table public.transacoes add column alternativas_ia integer[];

-- Análise do mês: guarda também a "impressão digital" do resumo usado, para saber se a dica
-- ainda vale (dados novos = resumo diferente = dica refeita). HMAC, não revela o conteúdo.
alter table public.analises add column resumo_hash text;
alter table public.analises add column origem text not null default 'ia' check (origem in ('ia', 'app'));
