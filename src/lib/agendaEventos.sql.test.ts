import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(`
    create table loc_contratos(id int, edificio_id int, locatario_id int, indice text, mes_aniversario date, periodicidade_meses int, status text, data_saida date);
    create table loc_vigencias(id int, contrato_id int, inicio date, fim date, seq int);
    create table loc_vigencia_degraus(vigencia_id int, a_partir date, origem text);
    create table loc_reajustes(contrato_id int, aniversario date, valor_aplicado numeric);
    create table loc_agenda_contratos(id int, contrato_id int, tipo text, data_evento date, status text, valor_novo numeric, observacao text, documento_id int, registrado_em timestamp);
    create table loc_contrato_unidades(contrato_id int, unidade_id int);
    create table loc_unidades(id int, nome text, tipo text);
    create table loc_locatarios(id int, nome text);
    create function loc_valor_em(int,date) returns numeric language sql as $$select 1000::numeric$$;
    create function loc_calcular_reajuste(int,date,numeric) returns table(mes_referencia date,percentual numeric,valor_calculado numeric,vigencia_a_partir date,estimado boolean) language sql as $$select null::date,null::numeric,null::numeric,null::date,false$$;
    insert into loc_contratos values
     (1,1,1,'IPCA','2026-01-01',12,'ativo',null),
     (2,1,2,'IGPM','2026-05-01',12,'ativo',null),
     (3,1,3,'IPCA','2026-05-01',12,'ativo',null);
    insert into loc_vigencias values
     (1,1,'2026-01-15','2030-01-15',0),
     (2,2,'2023-05-01','2027-04-30',0),
     (3,2,'2026-07-01','2027-04-30',1),
     (4,3,'2025-05-20','2028-05-19',0);
  `);
  const sql = readFileSync("drizzle/migrations/0044_agenda_eventos_reais_rotulos_boletos.sql", "utf8");
  await db.exec(sql.slice(0, sql.indexOf("create or replace view public.loc_v_agenda_notificacao")).replaceAll("current_date", "date '2026-12-01'"));
}, 30000);
afterAll(async () => db.close());
it("início em janeiro/2026 não gera reajuste no mesmo mês, mas mantém aniversário de 2027", async () => {
  const r = await db.query<{ data_evento: Date }>("select data_evento from loc_v_agenda_contratos where contrato_id=1 and tipo='reajuste'");
  expect(r.rows.map((r) => r.data_evento.toISOString().slice(0, 10))).toEqual(["2027-01-01"]);
});
it("aditivo de julho/2026 substitui o reajuste de maio/2026 na janela solicitada", async () => {
  const r = await db.query<{ status: string }>("select status from loc_v_agenda_contratos where contrato_id=2 and tipo='reajuste' and data_evento='2026-05-01'");
  expect(r.rows).toEqual([{ status: "realizado" }]);
});
it("contrato iniciado em maio/2025 sem aditivo mantém reajuste de maio/2026 pendente", async () => {
  const r = await db.query<{ status: string }>("select status from loc_v_agenda_contratos where contrato_id=3 and tipo='reajuste' and data_evento='2026-05-01'");
  expect(r.rows).toEqual([{ status: "pendente" }]);
});