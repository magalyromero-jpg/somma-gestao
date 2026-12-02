-- ============ ORÇADO 2027: PREMISSAS FIXAS + PROJEÇÃO ============
create table if not exists loc_orcamento_premissas (
  edificio_id uuid not null references loc_edificios(id),
  ano int not null,
  indice text not null check (indice in ('IPCA','IGPM','MEDIA','FIXO','NENHUM')),
  percentual numeric not null,
  fonte text,
  congelado boolean not null default false,
  primary key (edificio_id, ano, indice));
alter table loc_orcamento_premissas add column if not exists atualizado_em timestamptz not null default now();
alter table loc_orcamento_premissas add column if not exists atualizado_por uuid default auth.uid();
grant select, insert, update on public.loc_orcamento_premissas to authenticated;
grant all on public.loc_orcamento_premissas to service_role;
alter table loc_orcamento_premissas enable row level security;

create table if not exists loc_orcamento_premissas_hist (
  id bigserial primary key, edificio_id uuid not null, ano int not null, indice text not null,
  percentual_anterior numeric, percentual_novo numeric not null, congelado boolean,
  fonte text, alterado_em timestamptz not null default now(), alterado_por uuid default auth.uid());
grant select on public.loc_orcamento_premissas_hist to authenticated;
grant all on public.loc_orcamento_premissas_hist to service_role;
alter table loc_orcamento_premissas_hist enable row level security;
drop policy if exists orc_prem_hist_sel on loc_orcamento_premissas_hist;
create policy orc_prem_hist_sel on loc_orcamento_premissas_hist for select to authenticated using (loc_pode_ver(edificio_id));
create or replace function loc_orcamento_premissas_log() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'INSERT' or new.percentual is distinct from old.percentual or new.congelado is distinct from old.congelado then
    insert into loc_orcamento_premissas_hist(edificio_id, ano, indice, percentual_anterior, percentual_novo, congelado, fonte)
    values (new.edificio_id, new.ano, new.indice, case when tg_op = 'UPDATE' then old.percentual end, new.percentual, new.congelado, new.fonte);
    new.atualizado_em := now();
  end if;
  return new;
end $f$;
drop trigger if exists trg_orc_prem_log on loc_orcamento_premissas;
create trigger trg_orc_prem_log before insert or update on loc_orcamento_premissas for each row execute function loc_orcamento_premissas_log();
drop policy if exists orc_prem_sel on loc_orcamento_premissas;
drop policy if exists orc_prem_ins on loc_orcamento_premissas;
drop policy if exists orc_prem_upd on loc_orcamento_premissas;
create policy orc_prem_sel on loc_orcamento_premissas for select to authenticated using (loc_pode_ver(edificio_id));
create policy orc_prem_ins on loc_orcamento_premissas for insert to authenticated with check (loc_eh_admin(edificio_id) and not congelado);
create policy orc_prem_upd on loc_orcamento_premissas for update to authenticated using (loc_eh_admin(edificio_id) and not congelado) with check (loc_eh_admin(edificio_id));

create or replace function loc_orcamento_sugerir_premissas(p_edificio uuid, p_ano int)
returns void language plpgsql set search_path to 'public' as $$
declare v_ipca numeric; v_igpm numeric;
begin
  if not loc_eh_admin(p_edificio) then raise exception 'apenas administradores'; end if;
  select acumulado_12m into v_ipca from loc_indices where indice = 'IPCA' order by mes desc limit 1;
  select acumulado_12m into v_igpm from loc_indices where indice = 'IGPM' order by mes desc limit 1;
  insert into loc_orcamento_premissas(edificio_id, ano, indice, percentual, fonte) values
    (p_edificio, p_ano, 'IPCA',  coalesce(v_ipca, 0), 'acumulado 12m mais recente'),
    (p_edificio, p_ano, 'IGPM',  coalesce(v_igpm, 0), 'acumulado 12m mais recente'),
    (p_edificio, p_ano, 'MEDIA', round((coalesce(v_ipca,0) + coalesce(v_igpm,0)) / 2, 2), 'média IPCA/IGP-M'),
    (p_edificio, p_ano, 'NENHUM', 0, 'sem reajuste')
  on conflict do nothing;
end $$;

create or replace function loc_orcamento_projetado(p_edificio uuid, p_ano int)
returns table (contrato_id uuid, unidades text, locatario text, mes_vencimento date, mes_referencia date,
               valor numeric, marca text, percentual numeric, valor_base numeric)
language sql stable set search_path to 'public' as $$
  with base as (
    select c.id, c.locatario_id, c.competencia from loc_contratos c
     where c.edificio_id = p_edificio and c.status in ('ativo','em_renovacao') and c.data_saida is null
       and exists (select 1 from loc_contrato_unidades cu join loc_unidades u on u.id = cu.unidade_id
                    where cu.contrato_id = c.id and u.tipo in ('sala','loja'))),
  meses as (select generate_series(make_date(p_ano,1,1), make_date(p_ano,12,1), interval '1 month')::date as mv),
  grade as (
    select b.id, b.locatario_id, m.mv,
           case when coalesce(b.competencia,'posterior') = 'posterior' then (m.mv - interval '1 month')::date else m.mv end as ref
      from base b cross join meses m),
  ev as (
    select g.id, g.mv,
           e.tipo, e.indice,
           case when e.tipo = 'renovacao' then 0
                when e.indice = 'FIXO' then coalesce(e.percentual_sugerido, 0)
                else coalesce(p.percentual, 0) end as pct
      from grade g
      join loc_v_agenda_contratos e on e.contrato_id = g.id and e.tipo in ('reajuste','renovacao')
       and e.status in ('pendente','a_vencer','em_andamento')
       and (case when e.tipo = 'renovacao' and e.data_evento = (date_trunc('month', e.data_evento) + interval '1 month - 1 day')::date
                 then (date_trunc('month', e.data_evento) + interval '1 month')::date
                 else date_trunc('month', e.data_evento)::date end) <= g.ref
      left join loc_orcamento_premissas p on p.edificio_id = p_edificio and p.ano = p_ano and p.indice = e.indice),
  val as (
    select g.id, g.mv, g.ref,
           loc_valor_em(g.id, g.ref) as v_ref,
           coalesce(loc_valor_em(g.id, g.ref),
                    (select loc_valor_em(g.id, d::date) from generate_series(g.ref, (g.ref - interval '36 months')::date, interval '-1 month') d
                      where loc_valor_em(g.id, d::date) is not null order by d desc limit 1)) as v_usado
      from grade g),
  agg as (
    select id, mv,
           coalesce(exp(sum(ln(1 + pct/100.0)) filter (where tipo = 'reajuste')), 1) as fator,
           count(*) filter (where tipo = 'reajuste' and pct <> 0) as n_idx,
           count(*) filter (where tipo = 'renovacao') as n_ren,
           max(pct) filter (where tipo = 'reajuste') as pct_ult
      from ev group by id, mv)
  select g.id,
         (select string_agg(u.nome, ' + ' order by u.nome) from loc_contrato_unidades cu join loc_unidades u on u.id = cu.unidade_id
           where cu.contrato_id = g.id and u.tipo in ('sala','loja')),
         (select l.nome from loc_locatarios l where l.id = g.locatario_id),
         g.mv, g.ref,
         round(coalesce(vv.v_usado, 0) * coalesce(a.fator, 1), 2),
         case when coalesce(a.n_idx,0) > 0 then 'indice'
              when coalesce(a.n_ren,0) > 0 or vv.v_ref is null then 'mantem'
              when loc_valor_em(g.id, g.ref) is distinct from loc_valor_em(g.id, (g.ref - interval '1 month')::date) then 'degrau'
              else 'firme' end,
         case when coalesce(a.n_idx,0) > 0 then round((a.fator - 1) * 100, 2) end,
         vv.v_usado
    from grade g join val vv on vv.id = g.id and vv.mv = g.mv
    left join agg a on a.id = g.id and a.mv = g.mv
   order by 2, g.mv;
$$;