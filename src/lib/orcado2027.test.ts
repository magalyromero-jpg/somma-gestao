import { describe, expect, it } from "vitest";
import { liquido, montarOrcado } from "./orcado2027";

describe("Orçado 2027", () => {
  it("desconta a retenção orçada (Itajaí) como no Orçado 2026", () => {
    expect(liquido(10000, { id: "a", retencao_pct: 4.8, retencao_orcada_pct: null })).toBe(9520);
    expect(liquido(10000, { id: "a", retencao_pct: 4.8, retencao_orcada_pct: 0 })).toBe(10000);
  });
  it("soma por mês de vencimento e por marca", () => {
    const r = montarOrcado([
      { contrato_id: "x", unidades: "Sala 1", locatario: "A", mes_vencimento: "2027-01-01", valor: 100, marca: "firme", percentual: null, valor_base: 100 },
      { contrato_id: "x", unidades: "Sala 1", locatario: "A", mes_vencimento: "2027-02-01", valor: 104.58, marca: "indice", percentual: 4.58, valor_base: 100 },
      { contrato_id: "y", unidades: "Loja 1", locatario: "B", mes_vencimento: "2027-01-01", valor: 200, marca: "mantem", percentual: null, valor_base: 200 },
    ], []);
    expect(r.porMes[0]).toBe(300);
    expect(r.porMes[1]).toBe(104.58);
    expect(r.total).toBe(404.58);
    expect(r.porMarca.find((m) => m.marca === "indice")).toEqual({ marca: "indice", linhas: 1, valor: 104.58 });
    expect(r.lista[0].unidades).toBe("Sala 1");
  });
});
