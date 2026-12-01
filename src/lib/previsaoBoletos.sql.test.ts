import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

// Exercise the actual read-only RPC in isolated PostgreSQL, never production data.
const db = new PGlite();
const eid = "00000000-0000-0000-0000-000000000001";
const cid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const readMigration = () => {
  const filename = readdirSync("drizzle/migrations").sort().reverse().find((f) => f.endsWith("_rotulos_boletos.sql") || f.endsWith("_previsao_boletos.sql"));
  const path = process.env.PREVISAO_SQL_PATH ?? (filename ? `drizzle/migrations/${filename}` : "");
  if (!path) throw new Error("Previsão de boletos migration missing");
  const sql = readFileSync(path, "utf8");
  const inicio = sql.indexOf("create or replace function public.loc_previsao_boletos");
  return inicio < 0 ? sql : sql.slice(inicio);
};
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table loc_contratos(id uuid, edificio_id uuid, locatario_id uuid, competencia text, status text, data_saida date, retencao_pct numeric);
    create table loc_unidades(id uuid, nome text, tipo text);
    create table loc_contrato_unidades(contrato_id uuid, unidade_id uuid);
    create table loc_locatarios(id uuid, nome text);
    create table loc_vigencias(id uuid, contrato_id uuid, inicio date, fim date, seq int, valor_mensal numeric);
    create table loc_vigencia_degraus(vigencia_id uuid, a_partir date, valor_mensal numeric, valor_real numeric);
    create table agenda_fixture(contrato_id uuid, tipo text, indice text, data_evento date, status text);
    create view loc_v_agenda_contratos as select * from agenda_fixture;
    create function loc_valor_em(p_contrato uuid, p_ref date) returns numeric language sql stable as $$
      with v as (select * from loc_vigencias where contrato_id=p_contrato
       and inicio <= (date_trunc('month',p_ref)+interval '1 month - 1 day')::date
       and fim >= date_trunc('month',p_ref)::date order by seq desc limit 1)
      select coalesce((select coalesce(d.valor_real,d.valor_mensal) from loc_vigencia_degraus d
       where d.vigencia_id=(select id from v) and d.a_partir<=date_trunc('month',p_ref)::date
       order by a_partir desc limit 1),(select valor_mensal from v)); $$;
  `);
  const fixtures = [
    [101, "Sala 2201 + Sala 2202", "sala", 38000, "ativo", null, "posterior", 0],
    [102, "Sala 1701", "sala", 28298.90, "ativo", null, "posterior", 0],
    [103, "Sala 2002", "sala", 15082.20, "ativo", null, "posterior", 0],
    [104, "Loja 08", "loja", 5500, "em_renovacao", null, "posterior", 0],
    [105, "Sala 601", "sala", 71829.28, "ativo", null, "posterior", 10],
    [106, "Sala 1801", "sala", 20000, "ativo", null, "posterior", 0],
    [107, "Garagem 1", "garagem", 1000, "ativo", null, "posterior", 0],
    [108, "Sala 9", "sala", 1000, "encerrado", null, "posterior", 0],
    [109, "Sala 10", "sala", 1000, "ativo", "2026-07-20", "posterior", 0],
    [110, "Loja 1", "loja", 1000, "ativo", null, "antecipada", 0],
  ];
  for (const [n, nome, tipo, valor, status, saida, competencia, retencao] of fixtures) {
    const id = cid(Number(n));
    await db.query("insert into loc_contratos values($1,$2,$1,$3,$4,$5,$6)", [id, eid, competencia, status, saida, retencao]);
    await db.query("insert into loc_unidades values($1,$2,$3)", [id, nome, tipo]);
    await db.query("insert into loc_contrato_unidades values($1,$1)", [id]);
    await db.query("insert into loc_locatarios values($1,$2)", [id, nome]);
    await db.query("insert into loc_vigencias values($1,$1,$2,$3,1,$4)", [id, n === 101 ? "2026-12-01" : "2026-01-01", n === 104 ? "2026-11-17" : n === 101 ? "2029-11-30" : "2028-12-31", valor]);
  }
  await db.exec(`
    insert into agenda_fixture values
      ('${cid(101)}','renovacao',null,'2026-11-30','realizado'),
      ('${cid(102)}','reajuste','IGPM','2027-11-01','a_vencer'),
      ('${cid(103)}','reajuste','IGPM','2027-11-01','a_vencer'),
      ('${cid(104)}','renovacao',null,'2026-11-17','em_andamento'),
      ('${cid(110)}','reajuste','IPCA','2027-03-01','pendente');
    insert into loc_vigencia_degraus values ('${cid(106)}','2027-03-01',23000,23000.45);
    insert into loc_vigencias values ('${cid(201)}','${cid(101)}','2023-12-01','2026-11-30',0,35000);
    insert into loc_vigencia_degraus values ('${cid(101)}','2027-12-01',40000,40000);
  `);
  await db.exec(readMigration());
}, 90000);
afterAll(async () => db.close());
type Row = { contrato_id: string; mes_vencimento: Date; mes_referencia: Date; valor: string | null; situacao: string; valor_referencia: string | null };
async function semestre(inicio = "2027-01-01", fim = "2027-06-30") {
  return (await db.query<Row>("select * from loc_previsao_boletos($1,$2,$3)", [eid, inicio, fim])).rows;
}
describe("Previsão de Boletos — regras da consulta", () => {
  it("aditivo Línea preserva R$ 35.000,00 em dezembro/2026 e cobra R$ 38.000,00 em janeiro/2027", async () => {
    const rows = (await semestre("2026-12-01", "2027-01-31")).filter((r) => r.contrato_id === cid(101));
    expect(rows.map((r) => Number(r.valor))).toEqual([35000,38000]);
  });
  it("segundo ano Línea começa no boleto de janeiro/2028 com R$ 40.000,00", async () => {
    const rows = (await semestre("2027-12-01", "2028-01-31")).filter((r) => r.contrato_id === cid(101));
    expect(rows.map((r) => Number(r.valor))).toEqual([38000,40000]);
  });
  it("Línea renovada permanece em R$ 38.000,00 nos seis meses", async () => {
    const rows = (await semestre()).filter((r) => r.contrato_id === cid(101));
    expect(rows).toHaveLength(6);
    expect(rows.map((r) => Number(r.valor))).toEqual(Array(6).fill(38000));
  });
  it.each([[102, 28298.90], [103, 15082.20]])("Sala %s mantém o valor %s até o aniversário de novembro", async (id, valor) => {
    expect((await semestre()).filter((r) => r.contrato_id === cid(id)).map((r) => Number(r.valor))).toEqual(Array(6).fill(valor));
  });
  it("competência posterior passa a A Definir no mês seguinte ao aniversário", async () => {
    const rows = (await semestre("2027-07-01", "2027-12-31")).filter((r) => r.contrato_id === cid(102));
    expect(rows.map((r) => r.situacao)).toEqual(["previsto", "previsto", "previsto", "previsto", "previsto", "a_definir"]);
    expect(rows[5].valor).toBeNull();
    expect(rows[0].mes_referencia.toISOString().slice(0, 10)).toBe("2027-06-01");
  });
  it("DHL sem renovação fica A Definir e conserva R$ 5.500,00 apenas como referência", async () => {
    const rows = (await semestre()).filter((r) => r.contrato_id === cid(104));
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.situacao === "a_definir" && r.valor === null && Number(r.valor_referencia) === 5500)).toBe(true);
  });
  it("não aplica a retenção do Município ao valor bruto de R$ 71.829,28", async () => {
    expect((await semestre()).filter((r) => r.contrato_id === cid(105)).map((r) => Number(r.valor))).toEqual(Array(6).fill(71829.28));
  });
  it("degrau registrado em março entra no boleto de abril com centavos exatos", async () => {
    expect((await semestre()).filter((r) => r.contrato_id === cid(106)).map((r) => Number(r.valor))).toEqual([20000, 20000, 20000, 23000.45, 23000.45, 23000.45]);
  });
  it("exclui garagem, encerrados e contratos com saída registrada", async () => {
    expect((await semestre()).some((r) => [cid(107), cid(108), cid(109)].includes(r.contrato_id))).toBe(false);
  });
  it("competência antecipada aplica a incerteza no próprio mês do evento", async () => {
    expect((await semestre()).filter((r) => r.contrato_id === cid(110)).map((r) => r.situacao)).toEqual(["previsto", "previsto", "a_definir", "a_definir", "a_definir", "a_definir"]);
  });
});