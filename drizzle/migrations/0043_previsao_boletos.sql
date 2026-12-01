create or replace function public.loc_previsao_boletos(p_edificio uuid, p_inicio date, p_fim date)
returns table (contrato_id uuid, unidades text, locatario text, mes_vencimento date, mes_referencia date,
 valor numeric, situacao text, motivo text, data_evento date, valor_referencia numeric)
language sql stable security invoker set search_path to 'public' as $$
 with base as (
  select c.id, c.locatario_id, c.competencia from public.loc_contratos c
  where c.edificio_id = p_edificio and c.status in ('ativo', 'em_renovacao') and c.data_saida is null
  and exists (select 1 from public.loc_contrato_unidades cu join public.loc_unidades u on u.id = cu.unidade_id
    where cu.contrato_id = c.id and u.tipo in ('sala', 'loja'))
 ), meses as (
  select generate_series(date_trunc('month', p_inicio), date_trunc('month', p_fim), interval '1 month')::date as mv
 ), grade as (
  select b.id, b.locatario_id, m.mv,
   case when coalesce(b.competencia, 'posterior') = 'posterior' then (m.mv - interval '1 month')::date else m.mv end as ref
  from base b cross join meses m
 )
 select g.id,
  (select string_agg(u.nome, ' + ' order by u.nome) from public.loc_contrato_unidades cu
   join public.loc_unidades u on u.id = cu.unidade_id where cu.contrato_id = g.id and u.tipo in ('sala', 'loja')),
  (select l.nome from public.loc_locatarios l where l.id = g.locatario_id),
  g.mv, g.ref,
  case when ev.data_evento is null then public.loc_valor_em(g.id, g.ref) end,
  case when ev.data_evento is null then 'previsto' else 'a_definir' end,
  case when ev.data_evento is null then null when ev.tipo = 'reajuste' then 'Reajuste ' ||
   case ev.indice when 'IGPM' then 'IGP-M' when 'MEDIA' then 'Média IPCA/IGP-M' else coalesce(ev.indice, '') end
   else 'Fim de Contrato' end,
  ev.data_evento,
  coalesce(public.loc_valor_em(g.id, case when ev.data_evento is null then g.ref
    else (date_trunc('month', ev.data_evento) - interval '1 month')::date end),
   (select public.loc_valor_em(g.id, v.fim) from public.loc_vigencias v
    where v.contrato_id = g.id and v.inicio <= g.ref order by v.fim desc, v.seq desc limit 1))
 from grade g
 left join lateral (
  select e.tipo, e.indice, e.data_evento from public.loc_v_agenda_contratos e
  where e.contrato_id = g.id and e.tipo in ('reajuste', 'renovacao')
   and e.status in ('pendente', 'a_vencer', 'em_andamento') and date_trunc('month', e.data_evento) <= g.ref
  order by e.data_evento limit 1
 ) ev on true
 order by 2, g.mv;
$$;
revoke execute on function public.loc_previsao_boletos(uuid,date,date) from public, anon;
grant execute on function public.loc_previsao_boletos(uuid,date,date) to authenticated, service_role;