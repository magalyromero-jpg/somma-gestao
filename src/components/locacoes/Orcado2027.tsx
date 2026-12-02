import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Bloco } from "@/components/operacional/Shared";
import { tableClasses } from "@/components/locacoes/tabela";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { MESES, brl, dt, num2 } from "@/lib/locacoes";
import { liquido, montarOrcado, type Celula, type Marca } from "@/lib/orcado2027";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import sommaLogo from "@/assets/somma-logo-dark.png";

const db = supabase as any;
const ROTULO: Record<string, string> = { IPCA: "IPCA", IGPM: "IGP-M", MEDIA: "Média IPCA/IGP-M", NENHUM: "Nenhum", FIXO: "Fixo" };
const pctBR = (n: number) => `${Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
export const LEGENDA_MARCAS: [Marca, string][] = [["firme", "Firme: valor do contrato em vigor"], ["degrau", "Degrau ou carência prevista em contrato"], ["indice", "Reajuste por índice com % fixo"], ["mantem", "Vence ou renova no ano: mantém o valor atual"]];

const mesAbrev = (m?: string | null) => (m ? `${MESES[Number(m.slice(5, 7)) - 1].toLowerCase()}/${m.slice(0, 4)}` : null);
export function faixaPremissas(ano: number, prem: any[], bases: Record<string, string | null>, nomes: Record<string, string>) {
  const ordem = ["IPCA", "IGPM", "MEDIA"];
  const txt = ordem.map((i) => prem.find((p) => p.indice === i)).filter(Boolean).map((p) => `${p.indice === "MEDIA" ? "Média" : ROTULO[p.indice]} ${pctBR(p.percentual)}${mesAbrev(bases[p.indice]) ? ` (base ${mesAbrev(bases[p.indice])})` : ""}`).join(" · ");
  const cong = prem.length > 0 && prem.every((p) => p.congelado);
  const est = cong ? `congelado em ${dt(String(prem[0].atualizado_em).slice(0, 10))} por ${nomes[prem[0].atualizado_por] ?? "—"}` : "em edição";
  return `Premissas ${ano}: ${txt || "não cadastradas"} (fixos para o ano todo; acumulado 12 meses; ${est})`;
}

export function Orcado2027({ data, ano = 2027 }: { data: any; ano?: number }) {
  const ed = data.edificio.id as string;
  const qc = useQueryClient();
  const [visao, setVisao] = useState<"orc" | "ref" | "real" | "or">("orc");
  const [hist, setHist] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [congelando, setCongelando] = useState(false);
  const q = useQuery({
    queryKey: ["loc-orcado-premissas", ed, ano],
    queryFn: async () => {
      const rs = await Promise.all([
        db.rpc("loc_orcamento_projetado", { p_edificio: ed, p_ano: ano }),
        db.from("loc_orcamento_premissas").select("*").eq("edificio_id", ed).eq("ano", ano),
        db.from("loc_orcamento_premissas_hist").select("*").eq("edificio_id", ed).eq("ano", ano).order("alterado_em", { ascending: false }),
        db.from("loc_contratos").select("id,indice,retencao_pct,retencao_orcada_pct").eq("edificio_id", ed),
        db.rpc("loc_previsto_caixa", { p_edificio: ed, p_ano: ano }),
        db.from("loc_indices").select("indice,mes").eq("indice", "IPCA").order("mes", { ascending: false }).limit(1),
        db.from("loc_indices").select("indice,mes").eq("indice", "IGPM").order("mes", { ascending: false }).limit(1),
        db.from("loc_orcamento_congelado").select("*").eq("edificio_id", ed).eq("ano", ano),
      ]);
      for (const r of rs) if (r.error) throw r.error;
      const [projVivo, prem, hst, contr, prev, ipca, igpm, foto] = rs.map((r: any) => r.data ?? []);
      const proj = foto.length ? foto : projVivo;
      const ids = [...new Set([...prem.map((p: any) => p.atualizado_por), ...hst.map((h: any) => h.alterado_por)].filter(Boolean))];
      const pf = ids.length ? await db.from("profiles").select("user_id,nome,email").in("user_id", ids) : { data: [] };
      const nomes: Record<string, string> = Object.fromEntries((pf.data ?? []).map((p: any) => [p.user_id, p.nome || p.email]));
      const bases = { IPCA: ipca[0]?.mes ?? null, IGPM: igpm[0]?.mes ?? null };
      return { proj, prem, hst, contr, prev, nomes, bases, foto: foto.length > 0 };
    },
  });
  const r = useMemo(() => q.data && montarOrcado(q.data.proj, q.data.contr), [q.data]);
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando Orçado {ano}…</p>;
  if (q.error || !q.data || !r) return <p className="text-sm text-destructive">Não foi possível carregar o Orçado {ano}: {(q.error as Error)?.message}</p>;
  const { prem, hst, contr, prev, nomes, bases } = q.data;
  const faixa = faixaPremissas(ano, prem, bases, nomes);
  const congelado = prem.length > 0 && prem.every((p: any) => p.congelado);
  const idxContrato = new Map<string, string>(contr.map((c: any) => [c.id, c.indice]));
  const ret = new Map<string, any>(contr.map((c: any) => [c.id, c]));
  const impacto = (ind: string) => r.lista.filter((l) => idxContrato.get(l.contrato_id) === ind).reduce((s, l) => s + l.meses.reduce((a, c) => a + (c.marca === "indice" && c.base != null ? c.valor - liquido(c.base, ret.get(l.contrato_id)) : 0), 0), 0);
  const refMes = (id: string, i: number) => prev.filter((p: any) => p.contrato_id === id && Number(String(p.mes).slice(5, 7)) === i + 1).reduce((s: number, p: any) => s + Number(p.valor ?? 0), 0);
  const realMes = (id: string, i: number) => (data.pags ?? []).filter((p: any) => p.contrato_id === id && String(p.data_pagamento).startsWith(`${ano}-${String(i + 1).padStart(2, "0")}`)).reduce((s: number, p: any) => s + Number(p.valor_liquido ?? 0), 0);

  const salvar = async (indice: string, v: string) => {
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n)) return toast.error("Percentual inválido");
    const { error } = await db.from("loc_orcamento_premissas").update({ percentual: n }).eq("edificio_id", ed).eq("ano", ano).eq("indice", indice);
    if (error) return toast.error(error.message);
    toast.success(`${ROTULO[indice]} atualizado para ${pctBR(n)}`);
    qc.invalidateQueries({ queryKey: ["loc-orcado-premissas", ed, ano] });
  };
  const dica = (c: Celula, id: string) => c.marca === "indice" && c.base != null ? `Base ${brl(liquido(c.base, ret.get(id)))} + ${pctBR(c.percentual ?? 0)} (${ROTULO[idxContrato.get(id) ?? ""] ?? idxContrato.get(id)} fixo ${ano})` : c.marca === "mantem" ? "Vence ou renova no ano sem valor registrado: mantém o valor atual" : c.marca === "degrau" ? "Degrau ou carência prevista em contrato" : undefined;
  const Faixa = () => <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs" data-testid="faixa-premissas">{faixa} · <button className="underline" onClick={() => setHist(true)}>ver histórico</button></div>;

  const congelar = async () => {
    setCongelando(true);
    const { data: tot, error } = await db.rpc("loc_orcamento_congelar", { p_edificio: ed, p_ano: ano });
    setCongelando(false); setConfirmar(false);
    if (error) return toast.error(error.message);
    toast.success(`Orçado ${ano} congelado (bruto ${brl(Number(tot))})`);
    qc.invalidateQueries({ queryKey: ["loc-orcado-premissas", ed, ano] });
  };
  const exportarPdf = () => {
    const anterior = document.title;
    document.title = `Orcado_${ano}_${data.edificio.nome.replace(/\s+/g, "_")}`;
    const original = document.querySelector(".orcado-print");
    if (!original) return;
    const copia = original.cloneNode(true) as HTMLElement;
    copia.classList.remove("hidden"); copia.removeAttribute("aria-hidden"); copia.id = "orcado-impressao";
    document.body.appendChild(copia);
    document.body.classList.add("imprimindo-orcado");
    const st = document.createElement("style");
    st.id = "orcado-print-page";
    st.textContent = `@page { size: A4 landscape; margin: 10mm 8mm 12mm;
      @bottom-left { content: "Somma MFO"; font: 8pt Inter, sans-serif; color: #4D6571; }
      @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 8pt Inter, sans-serif; color: #4D6571; } }`;
    document.head.appendChild(st);
    const limpar = () => { document.body.classList.remove("imprimindo-orcado"); document.title = anterior; st.remove(); copia.remove(); window.removeEventListener("afterprint", limpar); };
    window.addEventListener("afterprint", limpar);
    window.print();
  };
  const botoesExport = <>
    <Button size="sm" variant="outline" onClick={exportarPdf}>Baixar PDF</Button>
    <Button size="sm" variant="outline" onClick={() => exportarExcel(ano, data.edificio.nome, faixa, r.lista, dica)}>Baixar Excel</Button>
  </>;
  const valorVisao = (l: typeof r.lista[number], i: number) => visao === "orc" ? l.meses[i].valor : visao === "ref" ? refMes(l.contrato_id, i) : visao === "real" ? realMes(l.contrato_id, i) : realMes(l.contrato_id, i) - l.meses[i].valor;
  const totMes = (i: number) => r.lista.reduce((s, l) => s + valorVisao(l, i), 0);

  return <>
    <Faixa />
    <Bloco titulo={`Premissas ${ano}`}>
      <div className={tableClasses.wrap}><table className={tableClasses.table}><thead><tr className={tableClasses.head}>
        {["Índice", "Percentual fixo", "Fonte", "Impacto no ano (R$)"].map((h, i) => <th key={h} className={cn(tableClasses.th, i >= 1 && i !== 2 && "text-right")}>{h}</th>)}
      </tr></thead><tbody>{["IPCA", "IGPM", "MEDIA", "NENHUM"].map((ind) => { const p = prem.find((x: any) => x.indice === ind); return <tr key={ind}>
        <td className={tableClasses.td}>{ROTULO[ind]}</td>
        <td className={tableClasses.num}>{p && data.admin && !congelado ? <Input aria-label={`Percentual ${ROTULO[ind]}`} className="ml-auto h-7 w-24 text-right" defaultValue={String(p.percentual).replace(".", ",")} onBlur={(e) => e.target.value.replace(",", ".") !== String(Number(p.percentual)) && salvar(ind, e.target.value)} /> : p ? pctBR(p.percentual) : "—"}</td>
        <td className={tableClasses.td}>{p?.fonte ?? "—"}</td>
        <td className={tableClasses.num}>{num2(impacto(ind))}</td>
      </tr>; })}</tbody></table></div>
      <p className="mt-2 text-xs text-muted-foreground">Índice Fixo usa o percentual do próprio contrato. {congelado ? "Premissas congeladas." : data.admin ? "Editável até o congelamento." : "Somente leitura."}</p>
    </Bloco>
    <Bloco titulo={`Orçado ${ano} por mês de vencimento (R$)`} acao={<div className="flex flex-wrap gap-2">
      {botoesExport}
      {data.admin && !congelado && <Button size="sm" onClick={() => setConfirmar(true)}>Congelar Orçado {ano}</Button>}
    </div>}>
      <div className={tableClasses.wrap}><table className={tableClasses.table}><thead><tr className={tableClasses.head}><th className={tableClasses.th}>Mês</th><th className={cn(tableClasses.th, "text-right")}>Orçado (R$)</th></tr></thead>
        <tbody>{r.porMes.map((v, i) => <tr key={i}><td className={tableClasses.td}>{MESES[i]}/{ano}</td><td className={tableClasses.num}>{num2(v)}</td></tr>)}
          <tr className="font-bold"><td className={tableClasses.td}>Total</td><td className={tableClasses.num}>{num2(r.total)}</td></tr></tbody></table></div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs">{r.porMarca.map((m) => <span key={m.marca} className={cn("rounded px-2 py-1", `orc-${m.marca}`)}>{LEGENDA_MARCAS.find((x) => x[0] === m.marca)?.[1]}: {m.linhas} meses · {brl(m.valor)}</span>)}</div>
    </Bloco>
    <Bloco titulo="Detalhe por Unidade" acao={<div className="flex flex-wrap gap-2">
      {([["orc", "Orçado"], ["ref", "Reforecast"], ["real", "Realizado"], ["or", "Orçado × Realizado"]] as const).map(([v, l]) => <Button key={v} size="sm" variant={visao === v ? "default" : "outline"} aria-pressed={visao === v} onClick={() => setVisao(v)}>{l}</Button>)}
      {botoesExport}
    </div>}>
      <Faixa />
      {visao === "orc" && <div className="my-2 flex flex-wrap gap-2 text-xs">{LEGENDA_MARCAS.map(([m, l]) => <span key={m} className={cn("rounded border px-2 py-0.5", `orc-${m}`)}>{l}</span>)}</div>}
      <div className={tableClasses.wrap}><table className={cn(tableClasses.table, "zen-wide")}><thead><tr className={tableClasses.head}>
        <th className={tableClasses.th}>Unidade</th><th className={tableClasses.th}>Locatário</th>{MESES.map((m) => <th key={m} className={cn(tableClasses.th, "text-right")}>{m}</th>)}<th className={cn(tableClasses.th, "text-right")}>Total</th>
      </tr></thead><tbody>
        {r.lista.map((l) => <tr key={l.contrato_id}><td className={cn(tableClasses.td, "font-medium zen-un")}>{l.unidades}</td><td className={cn(tableClasses.td, "zen-txt")}>{l.locatario}</td>
          {l.meses.map((c, i) => { const v = valorVisao(l, i); return <td key={i} className={cn(tableClasses.num, visao === "orc" && `orc-${c.marca}`)} title={visao === "orc" ? dica(c, l.contrato_id) : undefined}>{Math.abs(v) < 0.005 ? "—" : num2(v)}</td>; })}
          <td className={cn(tableClasses.num, "font-bold")}>{num2(l.meses.reduce((s, _c, i) => s + valorVisao(l, i), 0))}</td></tr>)}
        <tr className="font-bold"><td className={tableClasses.td}>Total</td><td className={tableClasses.td}></td>{MESES.map((_m, i) => <td key={i} className={tableClasses.num}>{num2(totMes(i))}</td>)}<td className={tableClasses.num}>{num2(MESES.reduce((s, _m, i) => s + totMes(i), 0))}</td></tr>
      </tbody></table></div>
    </Bloco>
    <AlertDialog open={confirmar} onOpenChange={setConfirmar}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Congelar Orçado {ano}?</AlertDialogTitle>
        <AlertDialogDescription asChild><div className="space-y-2 text-sm">
          <p>Total do Orçado {ano}: <strong>{brl(r.total)}</strong></p>
          <ul className="list-disc pl-5">{prem.map((p: any) => <li key={p.indice}>{ROTULO[p.indice]}: {pctBR(p.percentual)}{bases[p.indice] ? ` (base ${mesAbrev(bases[p.indice])})` : ""}</li>)}</ul>
          <p>As premissas ficam fixas (o histórico registra) e o Orçado {ano} é gravado como está agora. Não dá para desfazer pela tela.</p>
        </div></AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction disabled={congelando} onClick={(e) => { e.preventDefault(); congelar(); }}>Congelar</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <div className="orcado-print hidden" aria-hidden="true">
      <div className="op-cab"><img src={sommaLogo} alt="Somma" /><div><p>{data.edificio.nome} | Gestão de Locações</p><p>Gerado em {new Date().toLocaleDateString("pt-BR")} {new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p></div></div>
      <h1>Orçado {ano} — {data.edificio.nome}</h1>
      <p className="op-faixa">{faixa}</p>
      <div className="op-legenda">{LEGENDA_MARCAS.map(([m, l]) => <span key={m} className={`orc-${m}`}>{l}</span>)}</div>
      <table><thead><tr><th>Unidade</th><th>Locatário</th>{MESES.map((m) => <th key={m}>{m}</th>)}<th>Total</th></tr></thead>
        <tbody>{r.lista.map((l) => <tr key={l.contrato_id}><td>{l.unidades}</td><td>{l.locatario}</td>{l.meses.map((c, i) => <td key={i} className={`orc-${c.marca}`}>{Math.abs(c.valor) < 0.005 ? "—" : num2(c.valor)}</td>)}<td className="op-b">{num2(l.meses.reduce((s, c) => s + c.valor, 0))}</td></tr>)}
          <tr className="op-total"><td>Total</td><td></td>{r.porMes.map((v, i) => <td key={i}>{num2(v)}</td>)}<td>{num2(r.total)}</td></tr></tbody></table>
    </div>
    <Dialog open={hist} onOpenChange={setHist}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Histórico das premissas {ano}</DialogTitle></DialogHeader>
      <div className={tableClasses.wrap}><table className={tableClasses.table}><thead><tr className={tableClasses.head}>{["Quando", "Quem", "Índice", "% anterior", "% novo", "Congelado"].map((h) => <th key={h} className={tableClasses.th}>{h}</th>)}</tr></thead>
        <tbody>{hst.map((h: any) => <tr key={h.id}><td className={tableClasses.td}>{dt(String(h.alterado_em).slice(0, 10))} {String(h.alterado_em).slice(11, 16)}</td><td className={tableClasses.td}>{nomes[h.alterado_por] ?? "—"}</td><td className={tableClasses.td}>{ROTULO[h.indice] ?? h.indice}</td><td className={tableClasses.num}>{h.percentual_anterior == null ? "—" : pctBR(h.percentual_anterior)}</td><td className={tableClasses.num}>{pctBR(h.percentual_novo)}</td><td className={tableClasses.td}>{h.congelado ? "Sim" : "Não"}</td></tr>)}</tbody></table></div>
    </DialogContent></Dialog>
  </>;
}

async function exportarExcel(ano: number, edificio: string, faixa: string, lista: ReturnType<typeof montarOrcado>["lista"], dica: (c: Celula, id: string) => string | undefined) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Orçado ${ano}`);
  const fonte = { name: "Arial", size: 10 };
  const cor: Record<Marca, string | null> = { firme: null, degrau: "FFDCE9F7", indice: "FFFDECC8", mantem: "FFE5E7EB" };
  ws.getCell("A1").value = `Orçado ${ano} · ${edificio}`; ws.getCell("A1").font = { ...fonte, size: 12, bold: true };
  ws.getCell("A2").value = faixa; ws.getCell("A2").font = { ...fonte, italic: true };
  ws.getCell("A3").value = "Cores: azul = degrau/carência · âmbar = reajuste por índice com % fixo · cinza = mantém valor atual";
  const hdr = ws.getRow(5);
  ["Unidade", "Locatário", ...MESES.map((m) => `${m}/${ano}`), "Total"].forEach((t, i) => { const c = hdr.getCell(i + 1); c.value = t; c.font = { ...fonte, bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2E3E44" } }; });
  lista.forEach((l, k) => {
    const row = ws.getRow(6 + k); row.getCell(1).value = l.unidades; row.getCell(2).value = l.locatario;
    l.meses.forEach((c, i) => { const cell = row.getCell(3 + i); cell.value = c.valor; cell.numFmt = '"R$" #,##0.00'; const f = cor[c.marca]; if (f) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: f } }; const n = dica(c, l.contrato_id); if (n) cell.note = n; });
    row.getCell(15).value = { formula: `SUM(C${6 + k}:N${6 + k})` }; row.getCell(15).numFmt = '"R$" #,##0.00';
    row.eachCell((c) => { c.font = { ...c.font, ...fonte }; });
  });
  const t = ws.getRow(6 + lista.length); t.getCell(1).value = "Total"; t.font = { ...fonte, bold: true };
  for (let i = 3; i <= 15; i++) { const L = String.fromCharCode(64 + i); t.getCell(i).value = { formula: `SUM(${L}6:${L}${5 + lista.length})` }; t.getCell(i).numFmt = '"R$" #,##0.00'; }
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 5 }];
  ws.getColumn(1).width = 18; ws.getColumn(2).width = 34; for (let i = 3; i <= 15; i++) ws.getColumn(i).width = 14;
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([buf])); a.download = `Orcado_${ano}_${edificio.replace(/\s+/g, "_")}.xlsx`; a.click();
}
