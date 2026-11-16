-- Medir a IA de categorização: o palpite original fica guardado (categoria_ia) junto com a versão do pedido
-- (ia_versao: 1 = só exemplos recentes; 2 = exemplos parecidos + descrição das categorias). Aceito = você não trocou.
alter table public.transacoes
  add column categoria_ia integer references public.categorias(id) on delete set null,
  add column ia_versao smallint;

-- O que ainda está como a IA deixou conta como palpite da versão 1 (os que você já trocou não dá para saber).
update public.transacoes set categoria_ia = categoria_id, ia_versao = 1 where origem_categoria = 'ia' and categoria_id is not null;
