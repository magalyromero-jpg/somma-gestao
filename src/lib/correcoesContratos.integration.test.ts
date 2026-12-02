import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

// Read-only checks against the signed-in portal; never mutate live contracts.
const session = process.env.LOVABLE_BROWSER_SUPABASE_SESSION_JSON;
const env = readFileSync(".env", "utf8");
const value = (key: string) => env.match(new RegExp(`^${key}=["']?([^"'\\r\\n]+)`, "m"))?.[1] ?? "";
const client = session ? createClient(value("VITE_SUPABASE_URL"), value("VITE_SUPABASE_PUBLISHABLE_KEY"), {
  global: { headers: { Authorization: `Bearer ${JSON.parse(session).access_token}` } },
  auth: { persistSession: false, autoRefreshToken: false },
}) : null;
const edificio = "294d5d1d-a463-5721-98c8-ec1de1652929";
type Forecast = { unidades: string; valor: number | null; situacao: string; motivo: string | null; mes_vencimento: string };
let forecast: Forecast[] = [];
const db = () => { if (!client) throw new Error("Sessão de conferência ausente"); return client; };
describe.skipIf(!session)("Correções contratuais de 02/12/2026 — somente leitura", () => {
  beforeAll(async () => {
    const r = await db().rpc("loc_previsao_boletos", { p_edificio: edificio, p_inicio: "2027-01-01", p_fim: "2027-06-01" });
    expect(r.error).toBeNull();
    forecast = r.data ?? [];
  });
  const linha = (unidade: string) => forecast.filter((r) => r.unidades.startsWith(unidade)).sort((a,b) => a.mes_vencimento.localeCompare(b.mes_vencimento));
  it("Orçado 2026 permanece R$ 6.855.976,20", async () => {
    const r = await db().rpc("loc_orcado_caixa", { p_edificio: edificio, p_ano: 2026 });
    expect(r.error).toBeNull();
    expect((r.data ?? []).reduce((sum,x) => sum + Math.round(Number(x.valor)*100),0)).toBe(685597620);
  });
  it("CS Trade mantém R$ 16.099,14 até maio e ajuste IGP-M apenas em junho", () => {
    const rows = linha("Sala 1102");
    expect(rows.map((r) => r.valor)).toEqual([16099.14,16099.14,16099.14,16099.14,16099.14,null]);
    expect(rows.map((r) => r.situacao)).toEqual(["previsto","previsto","previsto","previsto","previsto","a_definir"]);
    expect(rows[5]?.motivo).toBe("Ajuste IGP-M");
  });
  it("Loja 02 cobra R$ 4.000,00 até março e R$ 5.000,00 de abril a junho", () => {
    const rows = linha("Loja 02");
    expect(rows.map((r) => r.valor)).toEqual([4000,4000,4000,5000,5000,5000]);
    expect(rows.map((r) => r.situacao)).toEqual(Array(6).fill("previsto"));
  });
  it.each([["Sala 2101",39400],["Sala 1201",39600],["Loja 04",6500]] as const)("%s mantém %s sem selo no semestre", (unidade,valor) => {
    const rows = linha(unidade);
    expect(rows.map((r) => r.valor)).toEqual(Array(6).fill(valor));
    expect(rows.map((r) => r.situacao)).toEqual(Array(6).fill("previsto"));
    expect(rows.every((r) => !r.motivo)).toBe(true);
  });
  it.each([["23f4ed4f-9faa-5c86-a735-9847a5653b5e","2027-10-01"],["dfcf1dbb-85c8-5c82-88ee-f7254a5ef521","2027-03-01"]])("%s fica FIXO sem reajuste IPCA em %s", async (id,data) => {
    const c = await db().from("loc_contratos").select("indice").eq("id",id).single();
    expect(c.error).toBeNull(); expect(c.data?.indice).toBe("FIXO");
    const a = await db().from("loc_v_agenda_contratos").select("tipo,indice").eq("contrato_id",id).eq("data_evento",data);
    expect(a.error).toBeNull(); expect((a.data ?? []).filter((r) => r.tipo === "reajuste" && r.indice === "IPCA")).toEqual([]);
  });
  it.each([
    ["dfca2c83-b786-5570-90b6-cb2e02769974","2027-10-01",44800],
    ["0bab0b3c-0d1f-541e-ad05-7cb6c03150fc","2027-10-01",44150],
    ["0bab0b3c-0d1f-541e-ad05-7cb6c03150fc","2028-10-01",47200],
    ["3dda4b16-93e4-548c-9d82-497aaf3799fd","2027-10-01",7250],
    ["52442a21-f468-58e0-a285-dd130bc78f86","2027-03-01",5000],
  ])("degrau %s em %s tem valor_real %s", async (id,data,valor) => {
    const r = await db().from("loc_vigencia_degraus").select("valor_real,origem").eq("vigencia_id",String(id)).eq("a_partir",String(data)).single();
    expect(r.error).toBeNull(); expect(Number(r.data?.valor_real)).toBe(valor); expect(r.data?.origem).toBe("acordo");
  });
});