// Orçado por premissas (ex.: 2027): agregação pura de loc_orcamento_projetado.
export type Marca = "firme" | "degrau" | "indice" | "mantem";
export type LinhaProjetada = { contrato_id: string; unidades: string | null; locatario: string | null; mes_vencimento: string; valor: number | string; marca: Marca; percentual: number | string | null; valor_base: number | string | null };
export type Retencao = { id: string; retencao_pct?: number | string | null; retencao_orcada_pct?: number | string | null };

/** Valor líquido (desconta a retenção orçada, como no Orçado 2026 — ex.: Município de Itajaí). */
export function liquido(valor: number, r?: Retencao) {
  const pct = Number(r?.retencao_orcada_pct ?? r?.retencao_pct ?? 0);
  return Math.round(valor * (1 - pct / 100) * 100) / 100;
}

export type Celula = { valor: number; marca: Marca; percentual: number | null; base: number | null };
export type LinhaOrcado = { contrato_id: string; unidades: string; locatario: string; meses: Celula[] };

export function montarOrcado(linhas: LinhaProjetada[], retencoes: Retencao[]) {
  const ret = new Map(retencoes.map((r) => [r.id, r]));
  const porContrato = new Map<string, LinhaOrcado>();
  for (const l of linhas) {
    let g = porContrato.get(l.contrato_id);
    if (!g) {
      g = { contrato_id: l.contrato_id, unidades: l.unidades ?? "—", locatario: l.locatario ?? "—", meses: Array.from({ length: 12 }, () => ({ valor: 0, marca: "firme" as Marca, percentual: null, base: null })) };
      porContrato.set(l.contrato_id, g);
    }
    const i = Number(String(l.mes_vencimento).slice(5, 7)) - 1;
    g.meses[i] = { valor: liquido(Number(l.valor ?? 0), ret.get(l.contrato_id)), marca: l.marca, percentual: l.percentual == null ? null : Number(l.percentual), base: l.valor_base == null ? null : Number(l.valor_base) };
  }
  const lista = [...porContrato.values()].sort((a, b) => ordemUnidade(a.unidades) - ordemUnidade(b.unidades) || a.unidades.localeCompare(b.unidades, "pt-BR", { numeric: true }));
  const porMes = Array.from({ length: 12 }, (_, i) => round2(lista.reduce((s, l) => s + l.meses[i].valor, 0)));
  const porMarca = (["firme", "degrau", "indice", "mantem"] as Marca[]).map((m) => {
    const cels = lista.flatMap((l) => l.meses.filter((c) => c.marca === m));
    return { marca: m, linhas: cels.length, valor: round2(cels.reduce((s, c) => s + c.valor, 0)) };
  });
  return { lista, porMes, porMarca, total: round2(porMes.reduce((s, v) => s + v, 0)) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const ordemUnidade = (u: string) => (u.startsWith("Sala") ? 0 : u.startsWith("Loja") ? 1 : 2);
