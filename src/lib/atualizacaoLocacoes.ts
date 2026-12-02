import type { QueryClient } from "@tanstack/react-query";

/** Telas que não devem reutilizar uma resposta antiga ao serem abertas. */
export const consultaSempreAtualizada = {
  staleTime: 0,
  gcTime: 0,
  refetchOnMount: "always" as const,
};

/** Prefixos incluem todos os períodos e modos de visualização dessas telas. */
export async function invalidarTelasLocacoes(qc: QueryClient) {
  await Promise.all([
    "loc-previsao-boletos",
    "loc-controle-recebimentos",
    "loc-edificio",
    "loc-evolucao-composicao",
    "loc-agenda",
  ].map((chave) => qc.invalidateQueries({ queryKey: [chave] })));
}