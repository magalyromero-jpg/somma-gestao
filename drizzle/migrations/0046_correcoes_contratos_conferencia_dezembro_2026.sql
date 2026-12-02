DO $$
DECLARE v_admin uuid := '2323edc1-1501-4ceb-9df8-66f227682e9f'; v_ctr uuid; v_vig uuid; r record; v_n int := 0; v_edificio uuid := '294d5d1d-a463-5721-98c8-ec1de1652929'; v_antes numeric; v_depois numeric; v_orcado_antes jsonb; v_orcado_depois jsonb;
BEGIN
  IF NOT public.has_role(v_admin, 'admin'::public.app_role) THEN RAISE EXCEPTION 'usuária autorizada não é administradora do portal'; END IF;
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  LOCK TABLE public.loc_contratos, public.loc_vigencias, public.loc_vigencia_degraus, public.loc_reajustes, public.loc_agenda_contratos IN SHARE ROW EXCLUSIVE MODE;
  SELECT coalesce(sum(o.valor),0), jsonb_agg(to_jsonb(o) ORDER BY o.contrato_id,o.mes) INTO v_antes,v_orcado_antes FROM public.loc_orcado_caixa(v_edificio,2026) o;
  IF v_antes <> 6855976.20 THEN RAISE EXCEPTION 'Orçado inicial inesperado: %',v_antes; END IF;
  SELECT c.id INTO STRICT v_ctr FROM public.loc_contratos c JOIN public.loc_contrato_unidades cu ON cu.contrato_id=c.id JOIN public.loc_unidades u ON u.id=cu.unidade_id WHERE u.nome='Sala 1102' AND c.edificio_id=v_edificio AND c.status IN ('ativo','em_renovacao') AND c.data_saida IS NULL;
  PERFORM public.loc_registrar_agenda(v_ctr,'reajuste',date '2026-05-01','realizado',16099.14,date '2026-06-01',null,'IGPM',0.62,null,'Reajuste IGP-M de maio/2026 (aniversário 20/05): R$ 16.000,00 para R$ 16.099,14, valor cobrado desde então. Registrado em 02/12/2026.');
  UPDATE public.loc_contratos SET indice='FIXO' WHERE id IN (SELECT c.id FROM public.loc_contratos c JOIN public.loc_contrato_unidades cu ON cu.contrato_id=c.id JOIN public.loc_unidades u ON u.id=cu.unidade_id WHERE u.nome IN ('Sala 2101','Loja 02') AND c.edificio_id=v_edificio AND c.status IN ('ativo','em_renovacao') AND c.data_saida IS NULL);
  FOR r IN SELECT * FROM (VALUES ('Sala 2101',date '2027-10-01',44800.00::numeric),('Sala 1201',date '2027-10-01',44150.00),('Sala 1201',date '2028-10-01',47200.00),('Loja 04',date '2027-10-01',7250.00),('Loja 02',date '2027-03-01',5000.00)) AS t(unidade,a_partir,valor)
  LOOP
    SELECT c.id INTO STRICT v_ctr FROM public.loc_contratos c JOIN public.loc_contrato_unidades cu ON cu.contrato_id=c.id JOIN public.loc_unidades u ON u.id=cu.unidade_id WHERE u.nome=r.unidade AND c.edificio_id=v_edificio AND c.status IN ('ativo','em_renovacao') AND c.data_saida IS NULL;
    SELECT v.id INTO v_vig FROM public.loc_vigencias v WHERE v.contrato_id=v_ctr AND v.inicio<=r.a_partir AND coalesce(v.fim,date '9999-12-31')>=r.a_partir ORDER BY v.seq DESC LIMIT 1;
    IF v_vig IS NULL THEN RAISE EXCEPTION 'sem vigência cobrindo % para %',r.a_partir,r.unidade; END IF;
    INSERT INTO public.loc_vigencia_degraus(vigencia_id,a_partir,valor_mensal,no_orcamento,origem,valor_real) VALUES(v_vig,r.a_partir,r.valor,false,'acordo',r.valor)
    ON CONFLICT(vigencia_id,a_partir) DO UPDATE SET valor_real=excluded.valor_real,origem='acordo';
    v_n:=v_n+1;
  END LOOP;
  SELECT coalesce(sum(o.valor),0),jsonb_agg(to_jsonb(o) ORDER BY o.contrato_id,o.mes) INTO v_depois,v_orcado_depois FROM public.loc_orcado_caixa(v_edificio,2026) o;
  IF v_depois<>v_antes OR v_orcado_depois IS DISTINCT FROM v_orcado_antes THEN RAISE EXCEPTION 'Orçado alterado; operação desfeita (antes %, depois %)',v_antes,v_depois; END IF;
  RAISE NOTICE 'degraus gravados: %; Orçado antes: %, depois: %',v_n,v_antes,v_depois;
END $$;