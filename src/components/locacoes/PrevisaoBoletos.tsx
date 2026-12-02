import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { gerarExcelBoletos, nomeArquivoBoletos } from "@/lib/previsaoBoletosExcel";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { brl, dt } from "@/lib/locacoes";
import { gradeBoletos, periodoBoletos, type BoletoPrevisto } from "@/lib/previsaoBoletos";
import sommaLogo from "@/assets/somma-logo-dark.png";

const mesesNomes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const mesNome = (mes: string) => `${mesesNomes[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
const subtitulo = "Valor do contrato em vigor, por mês de vencimento. Em destaque: meses com ajuste de índice ou vencimento de contrato ainda sem valor definido.";

function Celula({ dado, impressao }: { dado: BoletoPrevisto | undefined; impressao: boolean }) {
  if (!dado) return <>—</>;
  if (dado.situacao !== "a_definir") return <>{brl(dado.valor)}</>;
  const dica = `${dado.motivo ?? "Alteração Pendente"} em ${dt(dado.data_evento)} · Último Valor Conhecido: ${brl(dado.valor_referencia)}`;
  const rotulo = dado.motivo ?? "Alteração Pendente";
  if (impressao) return <span className="op-tag op-tag-amber whitespace-normal text-left">{rotulo}</span>;
  return <Tooltip><TooltipTrigger asChild><span tabIndex={0} className="op-tag op-tag-amber cursor-help whitespace-normal text-left" aria-label={dica}>{rotulo}</span></TooltipTrigger><TooltipContent className="max-w-72">{dica}</TooltipContent></Tooltip>;
}

export function PrevisaoBoletos({ edificioId, edificioNome }: { edificioId: string; edificioNome: string }) {
  const [semestre, setSemestre] = useState<"1" | "2">("1");
  const periodo = periodoBoletos(semestre);
  const { data = [], error, isLoading } = useQuery({
    queryKey: ["loc-previsao-boletos", edificioId, periodo.inicio, periodo.fim],
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const r = await supabase.rpc("loc_previsao_boletos", { p_edificio: edificioId, p_inicio: periodo.inicio, p_fim: periodo.fim });
      if (r.error) throw r.error;
      return (r.data ?? []).map((d): BoletoPrevisto => ({ ...d, situacao: d.situacao === "a_definir" ? "a_definir" : "previsto", valor: d.valor == null ? null : Number(d.valor), valor_referencia: d.valor_referencia == null ? null : Number(d.valor_referencia) }));
    },
  });
  const grade = gradeBoletos(data, periodo.meses);
  const ids = [...new Set(data.map((d) => d.contrato_id))].sort();
  const { data: cadastro = {} } = useQuery({
    queryKey: ["loc-previsao-boletos-cadastro", edificioId, ids.join(",")],
    enabled: ids.length > 0,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const r = await supabase.from("loc_contratos").select("id, dia_vencimento, loc_locatarios(documento)").in("id", ids);
      if (r.error) throw r.error;
      return Object.fromEntries((r.data ?? []).map((c) => [c.id, { dia: c.dia_vencimento, documento: (c.loc_locatarios as { documento: string | null } | null)?.documento ?? null }])) as Record<string, { dia: number | null; documento: string | null }>;
    },
  });
  const geradoEm = new Date().toLocaleDateString("pt-BR");
  const titulo = `Previsão de Emissão de Boletos · ${periodo.titulo}`;
  const exportar = () => {
    const original = document.querySelector(".boletos-print");
    if (!original) return;
    const copia = original.cloneNode(true) as HTMLElement;
    copia.classList.remove("hidden");
    copia.removeAttribute("aria-hidden");
    copia.id = "boletos-impressao";
    document.body.appendChild(copia);
    const anterior = document.title;
    document.title = `${titulo} - ${edificioNome}`;
    document.body.classList.add("imprimindo-boletos");
    const style = document.createElement("style");
    style.textContent = "@page { size: A4 landscape; margin: 12mm; }";
    document.head.appendChild(style);
    const limpar = () => {
      document.body.classList.remove("imprimindo-boletos");
      document.title = anterior;
      style.remove();
      copia.remove();
      window.removeEventListener("afterprint", limpar);
    };
    window.addEventListener("afterprint", limpar);
    window.print();
  };
  const [gerandoExcel, setGerandoExcel] = useState(false);
  const baixarExcel = async () => {
    setGerandoExcel(true);
    try {
      const blob = await gerarExcelBoletos({ edificio: edificioNome, periodo: periodo.titulo, meses: periodo.meses, linhas: grade.linhas, cadastro, geradoEm });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = nomeArquivoBoletos(edificioNome, periodo.meses);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } finally { setGerandoExcel(false); }
  };
  const tabela = (impressao: boolean) => <table className="boletos-tabela w-full text-xs" aria-label={impressao ? undefined : "Previsão Mensal de Boletos"}>
    <thead><tr className="border-b text-left"><th>Unidade</th><th>Locatário</th><th>Venc.</th>{periodo.meses.map((mes) => <th className="text-right" key={mes}>{mesNome(mes)}</th>)}</tr></thead>
    <tbody>{grade.linhas.map((linha) => <tr className="border-b" key={linha.id}>
      <td>{linha.unidades}</td><td className="boletos-locatario">{linha.locatario}<span className="block text-[10px] text-muted-foreground">{cadastro[linha.id]?.documento?.trim() || "CNPJ não informado"}</span></td>
      <td className="whitespace-nowrap tabular-nums">{cadastro[linha.id]?.dia ? `dia ${String(cadastro[linha.id]?.dia).padStart(2, "0")}` : "—"}</td>
      {linha.celulas.map((dado, i) => <td className="text-right tabular-nums whitespace-nowrap" key={periodo.meses[i]}><Celula dado={dado} impressao={impressao} /></td>)}
    </tr>)}</tbody>
    <tfoot><tr className="border-t font-semibold"><td colSpan={3}>Total Previsto (Sem Alteração)</td>{grade.totais.map((valor, i) => <td key={periodo.meses[i]} className="text-right whitespace-nowrap tabular-nums">{brl(valor)}</td>)}</tr>
      <tr><td colSpan={3}>Contratos com Alteração</td>{grade.indefinidos.map((n, i) => <td key={periodo.meses[i]} className="text-right tabular-nums">{n}</td>)}</tr></tfoot>
  </table>;
  const alteracoes = (impressao: boolean) => <section className="space-y-3" aria-label={impressao ? undefined : "Contratos com Alteração no Período"}>
    <h3 className="text-base">Contratos com Alteração no Período</h3>
    {!grade.alteracoes.length ? <p className="text-sm text-muted-foreground">Nenhum contrato com alteração pendente no período.</p> :
      <table className="boletos-alteracoes w-full text-xs"><thead><tr className="border-b text-left"><th>Unidade</th><th>Motivo</th><th>Data</th><th>A Partir De</th></tr></thead>
        <tbody>{grade.alteracoes.map((a) => <tr className="border-b" key={a.id}><td>{a.unidades}</td><td>{a.motivo}</td><td className="tabular-nums">{dt(a.data)}</td><td>{mesNome(a.aPartir)}</td></tr>)}</tbody>
      </table>}
  </section>;
  return <TooltipProvider><section className="space-y-4" aria-label="Previsão de Boletos">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-lg">Previsão de Emissão de Boletos</h2>
      <Select value={semestre} onValueChange={(v) => setSemestre(v === "2" ? "2" : "1")}><SelectTrigger className="w-48" aria-label="Período da Previsão"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">1º Semestre 2027</SelectItem><SelectItem value="2">2º Semestre 2027</SelectItem></SelectContent></Select>
      <Button variant="outline" size="sm" onClick={exportar} disabled={isLoading || !!error || !grade.linhas.length}><Download className="h-4 w-4" />Exportar PDF</Button>
      <Button variant="outline" size="sm" onClick={baixarExcel} disabled={gerandoExcel || isLoading || !!error || !grade.linhas.length}><FileSpreadsheet className="h-4 w-4" />Baixar Excel</Button>
    </div>
    <p className="text-sm text-muted-foreground">{subtitulo}</p>
    {error ? <p role="alert" className="text-destructive">Não foi possível consultar a previsão: {error.message}</p> : isLoading ? <p role="status">Carregando…</p> : !grade.linhas.length ? <p>Nenhum contrato ativo no período.</p> : <>{tabela(false)}{alteracoes(false)}</>}
    <div className="boletos-print hidden" aria-hidden="true">
      <div className="boletos-cabecalho"><img src={sommaLogo} alt="Somma" /><div><p>{edificioNome} | Gestão de Locações</p><p>Gerado em {geradoEm}</p></div></div>
      <h1>{titulo}</h1><p className="boletos-subtitulo">{subtitulo}</p>
      {tabela(true)}<div className="mt-6">{alteracoes(true)}</div>
    </div>
  </section></TooltipProvider>;
}