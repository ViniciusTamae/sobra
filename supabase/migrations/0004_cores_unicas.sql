-- Cada categoria com uma cor só dela.
-- 1) Corrige as repetidas que já existem: a categoria mais antiga fica com a cor; as outras ganham
--    a primeira cor livre da paleta (mesma lista de lib/cores.ts).
-- 2) Índice único (sem diferenciar maiúsculas) impede repetir daqui em diante.
do $$
declare
  paleta text[] := array['#C8452A', '#E9A93B', '#2E5EAA', '#8E4162', '#4E7D4D', '#B8742A', '#5B4B8A', '#2F8A86', '#3B4E7A', '#D0708A', '#7A5C3E', '#6E6A2E', '#1F5F5B', '#3F6E3E', '#A39A8A', '#E07A3F', '#8FA83A', '#4A90B8', '#A64CA6', '#6B8FD6', '#2D6A8F', '#9C6B9E', '#55A07A', '#B07D62', '#5A5A5A', '#7B3F2A', '#3A3F8F', '#17A2B8', '#E5679A'];
  r record;
  livre text;
begin
  for r in
    select c.id from public.categorias c
     where exists (select 1 from public.categorias o where upper(o.cor) = upper(c.cor) and o.id < c.id)
     order by c.id
  loop
    select p into livre
      from unnest(paleta) with ordinality as t(p, ordem)
     where not exists (select 1 from public.categorias x where upper(x.cor) = upper(t.p))
     order by ordem
     limit 1;
    if livre is null then
      raise exception 'Sem cores livres na paleta para corrigir a categoria %', r.id;
    end if;
    update public.categorias set cor = livre where id = r.id;
  end loop;
end $$;

create unique index categorias_cor_unica on public.categorias (upper(cor));
