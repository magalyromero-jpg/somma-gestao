create table public.loc_orcamento_congelado (
  edificio_id uuid not null references public.loc_edificios(id),
  ano int not null,
  contrato_id uuid not null,
  unidades text, locatario text,
  mes_vencimento date not null, mes_referencia date,
  valor numeric not null, marca text not null, percentual numeric, valor_base numeric,
  congelado_em timestamptz not null default now(),
  congelado_por uuid,
  primary key (edificio_id, ano, contrato_id, mes_vencimento)
);
grant select on public.loc_orcamento_congelado to authenticated;
grant all on public.loc_orcamento_congelado to service_role;
alter table public.loc_orcamento_congelado enable row level security;
create policy orc_cong_sel on public.loc_orcamento_congelado for select to authenticated using (public.loc_pode_ver(edificio_id));

create or replace function public.loc_orcamento_congelar(p_edificio uuid, p_ano int)
returns numeric language plpgsql security definer set search_path to 'public' as $$
declare v_total numeric;
begin
  if not public.loc_eh_admin(p_edificio) then raise exception 'somente administrador pode congelar o orçado'; end if;
  if exists (select 1 from loc_orcamento_congelado where edificio_id = p_edificio and ano = p_ano) then raise exception 'orçado % já congelado', p_ano; end if;
  if not exists (select 1 from loc_orcamento_premissas where edificio_id = p_edificio and ano = p_ano) then raise exception 'premissas % não cadastradas', p_ano; end if;
  insert into loc_orcamento_congelado (edificio_id, ano, contrato_id, unidades, locatario, mes_vencimento, mes_referencia, valor, marca, percentual, valor_base, congelado_por)
  select p_edificio, p_ano, p.contrato_id, p.unidades, p.locatario, p.mes_vencimento, p.mes_referencia, p.valor, p.marca, p.percentual, p.valor_base, auth.uid()
    from loc_orcamento_projetado(p_edificio, p_ano) p;
  update loc_orcamento_premissas set congelado = true, atualizado_em = now(), atualizado_por = auth.uid()
   where edificio_id = p_edificio and ano = p_ano;
  select sum(valor) into v_total from loc_orcamento_congelado where edificio_id = p_edificio and ano = p_ano;
  return v_total;
end $$;
revoke execute on function public.loc_orcamento_congelar(uuid, int) from public, anon;
grant execute on function public.loc_orcamento_congelar(uuid, int) to authenticated;