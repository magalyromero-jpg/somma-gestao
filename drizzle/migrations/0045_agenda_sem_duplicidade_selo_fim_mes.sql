create or replace view loc_v_agenda_contratos with (security_invoker = true) as
with base as (
  select c.id, c.edificio_id, c.indice, c.mes_aniversario, c.periodicidade_meses
    from loc_contratos c
   where c.status in ('ativo', 'em_renovacao') and c.data_saida is null),
ev as (
  select b.edificio_id, b.id as contrato_id, 'reajuste'::text as tipo, a.aniversario as data_evento, b.indice::text as indice
    from base b
    cross join lateral (select (b.mes_aniversario + make_interval(months => k * coalesce(nullif(b.periodicidade_meses, 0), 12)))::date as aniversario
                          from generate_series(-3, 3) k) a
   where b.indice in ('IPCA', 'IGPM', 'MEDIA') and b.mes_aniversario is not null
     and a.aniversario between date_trunc('year', current_date)::date and (current_date + interval '12 months')::date
     and date_trunc('month', a.aniversario) > (select date_trunc('month', min(v0.inicio)) from loc_vigencias v0 where v0.contrato_id = b.id)
     and a.aniversario <= (select coalesce(max(v1.fim), date '9999-12-31') from loc_vigencias v1 where v1.contrato_id = b.id)
  union all
  select b.edificio_id, b.id, 'degrau', d.a_partir, null
    from base b
    join loc_vigencias v on v.contrato_id = b.id
    join loc_vigencia_degraus d on d.vigencia_id = v.id
   where d.origem = 'degrau' and d.a_partir > date_trunc('month', v.inicio)::date
     and v.seq = (select max(v2.seq) from loc_vigencias v2 where v2.contrato_id = b.id)
     and d.a_partir between date_trunc('year', current_date)::date and (current_date + interval '12 months')::date
     and not (b.indice in ('IPCA', 'IGPM', 'MEDIA') and b.mes_aniversario is not null
              and extract(month from d.a_partir) = extract(month from b.mes_aniversario))
  union all
  select distinct b.edificio_id, b.id, 'renovacao', v.fim, null
    from base b
    join loc_vigencias v on v.contrato_id = b.id
   where v.fim between date_trunc('year', current_date)::date and (current_date + interval '12 months')::date),
cls as (
  select e.*, g.id as registro_id, g.status as reg_status, g.valor_novo as reg_valor, g.observacao as reg_obs, g.documento_id,
         g.registrado_em,
         case
           when g.status is not null then g.status
           when e.tipo = 'reajuste' and (exists (select 1 from loc_reajustes r where r.contrato_id = e.contrato_id
                    and date_trunc('month', r.aniversario) = date_trunc('month', e.data_evento) and r.valor_aplicado is not null)
                 or exists (select 1 from loc_vigencias v where v.contrato_id = e.contrato_id and v.seq > 0
                    and v.inicio between (e.data_evento - interval '11 months')::date and (e.data_evento + interval '4 months')::date)) then 'realizado'
           when e.tipo = 'degrau' and e.data_evento <= current_date then 'realizado'
           when e.tipo = 'renovacao' and exists (select 1 from loc_vigencias v where v.contrato_id = e.contrato_id
                    and v.inicio > e.data_evento - 40 and coalesce(v.fim, date '9999-12-31') > e.data_evento) then 'realizado'
           when e.data_evento < current_date then 'pendente'
           else 'a_vencer' end as status_final
    from ev e
    left join loc_agenda_contratos g on g.contrato_id = e.contrato_id and g.tipo = e.tipo and g.data_evento = e.data_evento)
select k.edificio_id, k.contrato_id, k.tipo, k.data_evento, k.status_final as status,
       (k.registro_id is not null) as registrado,
       (select string_agg(u.nome, ' + ' order by u.nome) from loc_contrato_unidades cu join loc_unidades u on u.id = cu.unidade_id
         where cu.contrato_id = k.contrato_id and u.tipo <> 'garagem') as unidades,
       (select l.nome from loc_contratos c join loc_locatarios l on l.id = c.locatario_id where c.id = k.contrato_id) as locatario,
       k.indice,
       va.valor as valor_atual,
       r.mes_referencia, r.percentual as percentual_sugerido, r.valor_calculado as valor_sugerido,
       coalesce(r.vigencia_a_partir, (date_trunc('month', k.data_evento))::date) as vigencia_sugerida,
       coalesce(r.estimado, false) as indice_estimado,
       coalesce(case when k.tipo = 'renovacao' and k.reg_status is distinct from 'realizado' then null else k.reg_valor end,
                case when k.status_final = 'realizado' and k.tipo <> 'renovacao'
                     then loc_valor_em(k.contrato_id, (date_trunc('month', k.data_evento) + interval '1 month')::date) end) as valor_novo,
       k.reg_obs as observacao, k.documento_id, k.registrado_em
  from cls k
  cross join lateral (select loc_valor_em(k.contrato_id, (date_trunc('month', k.data_evento) - interval '1 month')::date) as valor) va
  left join lateral (select * from loc_calcular_reajuste(k.contrato_id, k.data_evento, va.valor)
                      where k.tipo = 'reajuste' and k.status_final <> 'realizado' and va.valor is not null) r on true;
create or replace function loc_previsao_boletos(p_edificio uuid, p_inicio date, p_fim date)
returns table (contrato_id uuid, unidades text, locatario text, mes_vencimento date, mes_referencia date,
               valor numeric, situacao text, motivo text, data_evento date, valor_referencia numeric)
language sql stable set search_path to 'public' as $$
  with base as (
    select c.id, c.locatario_id, c.competencia
      from loc_contratos c
     where c.edificio_id = p_edificio and c.status in ('ativo', 'em_renovacao') and c.data_saida is null
       and exists (select 1 from loc_contrato_unidades cu join loc_unidades u on u.id = cu.unidade_id
                    where cu.contrato_id = c.id and u.tipo in ('sala', 'loja'))),
  meses as (
    select generate_series(date_trunc('month', p_inicio), date_trunc('month', p_fim), interval '1 month')::date as mv),
  grade as (
    select b.id, b.locatario_id, m.mv,
           case when coalesce(b.competencia, 'posterior') = 'posterior' then (m.mv - interval '1 month')::date else m.mv end as ref
      from base b cross join meses m)
  select g.id,
         (select string_agg(u.nome, ' + ' order by u.nome) from loc_contrato_unidades cu join loc_unidades u on u.id = cu.unidade_id
           where cu.contrato_id = g.id and u.tipo in ('sala', 'loja')),
         (select l.nome from loc_locatarios l where l.id = g.locatario_id),
         g.mv, g.ref,
         case when ev.data_evento is null then loc_valor_em(g.id, g.ref) end,
         case when ev.data_evento is null then 'previsto' else 'a_definir' end,
         case when ev.data_evento is null then null
              when ev.tipo = 'reajuste' then 'Ajuste ' || case ev.indice when 'IGPM' then 'IGP-M' when 'MEDIA' then 'Média IPCA/IGP-M' else coalesce(ev.indice, '') end
              else 'Vencimento de Contrato' end,
         ev.data_evento,
         loc_valor_em(g.id, g.ref)
    from grade g
    left join lateral (
      select e.tipo, e.indice, e.data_evento
        from loc_v_agenda_contratos e
       where e.contrato_id = g.id and e.tipo in ('reajuste', 'renovacao')
         and e.status in ('pendente', 'a_vencer', 'em_andamento')
         and (case when e.tipo = 'renovacao' and e.data_evento = (date_trunc('month', e.data_evento) + interval '1 month - 1 day')::date
                   then (date_trunc('month', e.data_evento) + interval '1 month')::date
                   else date_trunc('month', e.data_evento)::date end) <= g.ref
       order by e.data_evento limit 1) ev on true
   order by 2, g.mv;
$$;