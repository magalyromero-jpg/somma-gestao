export type BoletoPrevisto = {
  contrato_id: string; unidades: string; locatario: string;
  mes_vencimento: string; mes_referencia: string;
  valor: number | null; situacao: "previsto" | "a_definir";
  motivo: string | null; data_evento: string | null; valor_referencia: number | null;
};
export function periodoBoletos(semestre: "1" | "2") {
  const inicio = semestre === "1" ? 1 : 7;
  return {
    inicio: `2027-${String(inicio).padStart(2, "0")}-01`,
    fim: semestre === "1" ? "2027-06-30" : "2027-12-31",
    meses: Array.from({ length: 6 }, (_, i) => `2027-${String(inicio + i).padStart(2, "0")}-01`),
    titulo: `${semestre}º Semestre 2027`,
  };
}
export function compararUnidades(a: string, b: string) {
  const grupo = (s: string) => s.startsWith("Sala") ? 0 : s.startsWith("Loja") ? 1 : 2;
  return grupo(a) - grupo(b) || a.localeCompare(b, "pt-BR", { numeric: true });
}
export function gradeBoletos(dados: BoletoPrevisto[], meses: string[]) {
  const contratos = new Map<string, { id: string; unidades: string; locatario: string; celulas: (BoletoPrevisto | undefined)[] }>();
  const totais = meses.map(() => 0);
  const indefinidos = meses.map(() => 0);
  for (const dado of dados) {
    const i = meses.indexOf(dado.mes_vencimento.slice(0, 10));
    if (i < 0) continue;
    const linha = contratos.get(dado.contrato_id) ?? { id: dado.contrato_id, unidades: dado.unidades, locatario: dado.locatario, celulas: meses.map(() => undefined) };
    linha.celulas[i] = dado;
    contratos.set(dado.contrato_id, linha);
  }
  const linhas = [...contratos.values()].sort((a, b) => compararUnidades(a.unidades, b.unidades));
  const alteracoes: { id: string; unidades: string; motivo: string | null; data: string | null; aPartir: string }[] = [];
  for (const linha of linhas) {
    linha.celulas.forEach((celula, i) => {
      if (celula?.situacao === "a_definir") indefinidos[i]++;
      else if (celula?.situacao === "previsto" && celula.valor != null) totais[i] += Math.round(celula.valor * 100);
    });
    const primeira = linha.celulas.find((c) => c?.situacao === "a_definir");
    if (primeira) alteracoes.push({ id: linha.id, unidades: linha.unidades, motivo: primeira.motivo, data: primeira.data_evento, aPartir: primeira.mes_vencimento });
  }
  return { linhas, totais: totais.map((v) => v / 100), indefinidos, alteracoes };
}