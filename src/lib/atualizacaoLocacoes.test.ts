import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { consultaSempreAtualizada, invalidarTelasLocacoes } from "./atualizacaoLocacoes";

describe("atualização das telas de locações", () => {
  for (const chave of ["loc-controle-recebimentos", "loc-agenda"]) {
    it(`${chave} consulta novamente ao abrir mesmo com resposta anteriormente válida`, async () => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } } });
      const queryKey = [chave, "edificio", 2027];
      qc.setQueryData(queryKey, 35000);
      const queryFn = vi.fn(async () => 38000);
      const observer = new QueryObserver(qc, { queryKey, queryFn, ...consultaSempreAtualizada });
      const parar = observer.subscribe(() => {});
      await vi.waitFor(() => expect(qc.getQueryData(queryKey)).toBe(38000));
      expect(queryFn).toHaveBeenCalledTimes(1);
      parar();
      await vi.waitFor(() => expect(qc.getQueryState(queryKey)).toBeUndefined());
      const reaberto = new QueryObserver(qc, { queryKey, queryFn, ...consultaSempreAtualizada });
      const pararNovamente = reaberto.subscribe(() => {});
      await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
      pararNovamente();
      qc.clear();
    });
  }

  it("importação invalida as quatro telas em todos os períodos e modos sem trocar valores", async () => {
    const qc = new QueryClient();
    const chaves = [
      ["loc-previsao-boletos", "edificio", "2027-01-01", "2027-06-30"],
      ["loc-previsao-boletos", "edificio", "2027-07-01", "2027-12-31"],
      ["loc-controle-recebimentos", "edificio", "mes", 2026],
      ["loc-controle-recebimentos", "edificio", "mes", 2027],
      ["loc-edificio", "zen", "admin"],
      ["loc-edificio", "edificio", "cliente"],
      ["loc-evolucao-composicao", "edificio", "2026-12-01"],
      ["loc-agenda", "edificio"],
    ];
    for (const chave of chaves) qc.setQueryData(chave, 6855976.20);
    qc.setQueryData(["outra-tela"], 123);
    await invalidarTelasLocacoes(qc);
    for (const chave of chaves) {
      expect(qc.getQueryState(chave)?.isInvalidated).toBe(true);
      expect(qc.getQueryData(chave)).toBe(6855976.20);
    }
    expect(qc.getQueryState(["outra-tela"])?.isInvalidated).toBe(false);
    qc.clear();
  });

  it("a próxima visita busca o novo valor de uma tela invalidada", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    const queryKey = ["loc-evolucao-composicao", "edificio", "2026-12-01"];
    qc.setQueryData(queryKey, 35000);
    await invalidarTelasLocacoes(qc);
    const queryFn = vi.fn(async () => 38000);
    const observer = new QueryObserver(qc, { queryKey, queryFn });
    const parar = observer.subscribe(() => {});
    await vi.waitFor(() => expect(qc.getQueryData(queryKey)).toBe(38000));
    expect(queryFn).toHaveBeenCalledTimes(1);
    parar();
    qc.clear();
  });
});