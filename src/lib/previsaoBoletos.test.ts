import { describe, expect, it } from "vitest";
import { gradeBoletos, periodoBoletos, type BoletoPrevisto } from "./previsaoBoletos";
const meses = periodoBoletos("1").meses;
const row = (id: string, unidades: string, mes: string, valor: number | null, situacao: BoletoPrevisto["situacao"] = "previsto"): BoletoPrevisto => ({ contrato_id: id, unidades, mes_vencimento: mes, mes_referencia: mes, locatario: "Locatário", valor, situacao, motivo: "Reajuste IGP-M", data_evento: "2027-03-01", valor_referencia: 5500 });
describe("Tabela de Previsão de Boletos", () => {
  it("períodos cobrem janeiro a junho e julho a dezembro de 2027", () => {
    expect(periodoBoletos("1")).toMatchObject({ inicio: "2027-01-01", fim: "2027-06-30" });
    expect(periodoBoletos("2")).toMatchObject({ inicio: "2027-07-01", fim: "2027-12-31" });
    expect(periodoBoletos("2").meses).toHaveLength(6);
  });
  it("totaliza somente valores previstos, sem somar o valor de referência", () => {
    const grade = gradeBoletos([row("1", "Sala 1701", meses[0], 28298.90), row("2", "Sala 2002", meses[0], 15082.20), row("3", "Loja 08", meses[0], null, "a_definir")], meses);
    expect(grade.totais[0]).toBe(43381.10);
    expect(grade.indefinidos[0]).toBe(1);
  });
  it("lista uma alteração por contrato com o primeiro vencimento indefinido", () => {
    const grade = gradeBoletos([row("1", "Loja 08", meses[4], null, "a_definir"), row("1", "Loja 08", meses[3], null, "a_definir")], meses);
    expect(grade.alteracoes).toHaveLength(1);
    expect(grade.alteracoes[0].aPartir).toBe("2027-04-01");
  });
  it("ordena salas antes de lojas e números em ordem natural", () => {
    const grade = gradeBoletos([row("1", "Loja 08", meses[0], 5500), row("2", "Sala 1001", meses[0], 5500), row("3", "Sala 902", meses[0], 5500)], meses);
    expect(grade.linhas.map((r) => r.unidades)).toEqual(["Sala 902", "Sala 1001", "Loja 08"]);
  });
});