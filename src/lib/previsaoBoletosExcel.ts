import type { Workbook } from "exceljs";
import type { BoletoPrevisto } from "@/lib/previsaoBoletos";

type Linha = { id: string; unidades: string; locatario: string; celulas: (BoletoPrevisto | undefined)[] };
type Cadastro = Record<string, { dia: number | null; documento: string | null }>;
const nomes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const mesNome = (m: string) => `${nomes[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const BRL = '"R$" #,##0.00';
const fonte = { name: "Arial", size: 10 };
const cab = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
const fundoCab = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF2E3E44" } };
const ambar = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFFDECC8" } };
const col = (n: number) => { let s = ""; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const dataBR = (d: string | null) => d ? d.slice(0, 10).split("-").reverse().join("/") : "";
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function nomeArquivoBoletos(edificio: string, meses: string[]) {
  return `Previsao_Boletos_${slug(edificio)}_${meses[0].slice(0, 7)}_a_${meses[meses.length - 1].slice(0, 7)}.xlsx`;
}

export async function gerarExcelBoletos(p: { edificio: string; periodo: string; meses: string[]; linhas: Linha[]; cadastro: Cadastro; geradoEm: string }) {
  const ExcelJS = (await import("exceljs")).default;
  const wb: Workbook = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Previsão de Boletos");
  const nm = p.meses.length, cTotal = 5 + nm, ultima = col(cTotal);
  ws.getCell("A1").value = `Previsão de Emissão de Boletos · ${p.edificio} · ${p.periodo}`;
  ws.getCell("A1").font = { ...fonte, size: 12, bold: true };
  ws.getCell("A2").value = "Valores pelo mês de vencimento. Selo = valor ainda a definir (reajuste de índice ou vencimento de contrato)";
  ws.getCell("A2").font = { ...fonte, italic: true };
  const hdr = ws.getRow(4);
  ["Unidade", "Locatário", "CNPJ", "Venc. (dia)", ...p.meses.map(mesNome), "Total do semestre"].forEach((t, i) => {
    const c = hdr.getCell(i + 1); c.value = t; c.font = cab; c.fill = fundoCab; c.alignment = { horizontal: i >= 4 ? "right" : "left" };
  });
  const r0 = 5;
  p.linhas.forEach((l, k) => {
    const r = ws.getRow(r0 + k), cad = p.cadastro[l.id];
    r.getCell(1).value = l.unidades; r.getCell(2).value = l.locatario;
    r.getCell(3).value = cad?.documento?.trim() || "";
    r.getCell(4).value = cad?.dia ?? null;
    l.celulas.forEach((d, i) => {
      const c = r.getCell(5 + i);
      if (d?.situacao === "a_definir") { c.value = d.motivo ?? "Alteração Pendente"; c.fill = ambar; c.alignment = { horizontal: "right" }; }
      else if (d?.valor != null) { c.value = Number(d.valor); c.numFmt = BRL; }
    });
    const t = r.getCell(cTotal); t.value = { formula: `SUM(E${r0 + k}:${col(4 + nm)}${r0 + k})` }; t.numFmt = BRL;
    r.eachCell({ includeEmpty: true }, (c) => { c.font = fonte; });
  });
  const rf = r0 + p.linhas.length, fim = rf - 1;
  const tot = ws.getRow(rf), cnt = ws.getRow(rf + 1);
  tot.getCell(1).value = "Total Previsto (Sem Alteração)"; cnt.getCell(1).value = "Contratos com Alteração";
  for (let i = 0; i <= nm; i++) {
    const L = col(5 + i);
    const c = tot.getCell(5 + i); c.value = { formula: `SUM(${L}${r0}:${L}${fim})` }; c.numFmt = BRL;
    if (i < nm) cnt.getCell(5 + i).value = { formula: `SUMPRODUCT(--ISTEXT(${L}${r0}:${L}${fim}))` };
  }
  [tot, cnt].forEach((r) => { for (let i = 1; i <= cTotal; i++) r.getCell(i).font = { ...fonte, bold: true }; });
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 4 }];
  ws.autoFilter = { from: "A4", to: `${ultima}${fim}` };
  [14, 38, 22, 11, ...p.meses.map(() => 22), 18].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  const wa = wb.addWorksheet("Contratos com Alteração");
  const h2 = wa.addRow(["Unidade", "Locatário", "Motivo", "Data do evento", "A partir de", "Valor de referência"]);
  h2.eachCell((c) => { c.font = cab; c.fill = fundoCab; });
  for (const l of p.linhas) {
    const d = l.celulas.find((c) => c?.situacao === "a_definir");
    if (!d) continue;
    const r = wa.addRow([l.unidades, l.locatario, d.motivo ?? "Alteração Pendente", dataBR(d.data_evento), mesNome(d.mes_vencimento), d.valor_referencia != null ? Number(d.valor_referencia) : null]);
    r.getCell(6).numFmt = BRL; r.eachCell({ includeEmpty: true }, (c) => { c.font = fonte; });
  }
  wa.views = [{ state: "frozen", ySplit: 1 }];
  [14, 38, 28, 15, 12, 20].forEach((w, i) => { wa.getColumn(i + 1).width = w; });

  const wp = wb.addWorksheet("Premissas");
  wp.getCell("A1").value = `Previsão baseada nos contratos vigentes em ${p.geradoEm}. Boleto vence no dia indicado e refere-se ao aluguel do mês anterior. Valores com selo dependem de índice oficial ou renovação e não estão somados. O Orçado 2026 não é afetado.`;
  wp.getCell("A1").font = fonte; wp.getCell("A1").alignment = { wrapText: true, vertical: "top" };
  wp.getColumn(1).width = 110; wp.getRow(1).height = 45;

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
