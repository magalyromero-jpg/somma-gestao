# Segurança — nove alertas selecionados
- [x] Restringir as nove tabelas selecionadas aos perfis autorizados, sem alterar dados, cálculos ou outros alertas.
- [x] 99 testes de permissões passaram; nove leituras autorizadas e bloqueios anônimos conferidos no portal autenticado, sem erros; Orçado 2026 R$ 6.855.976,20 preservado. Nova verificação resolveu os nove alertas, confirmados pela ferramenta de gestão; quatro alertas fora da seleção permanecem intocados.

# Correções contratuais — conferência de dezembro/2026
- [x] Executar migration solicitada para CS Trade, Cronos, Transit, Empório Figueira e Loja 02 com Magaly autorizada; trava conferiu todos os valores do Orçado 2026 antes/depois, R$ 6.855.976,20.
- [x] Conferir previsão jan–jun/2027 pela tela autenticada e 13 testes somente leitura; cinco degraus futuros confirmados, sem reajustes IPCA para Cronos em 10/2027 ou Loja 02 em 03/2027; PDFs e lembretes de 2028 não executados.

# Contrato Superia — Sala 1602
- [x] Cadastrar locatária, contrato ativo, vigência e observação sem alterar os contratos encerrados; Orçado 2026 permaneceu R$ 6.855.976,20.
- [ ] Aplicar carência, IPCA e vínculo das vagas existentes pela migration fornecida: parado porque não há administrador em loc_acessos; migration integralmente desfeita.
- [ ] Conferir previsão jan–jun/2027, reajuste nov/2027 e vagas após liberar o Passo 2; PDF somente para anexação manual.

# Atualização das telas
- [x] Buscar Valores a Receber e calendário novamente a cada abertura, sem reutilizar cache antigo; lista Renovações também consulta ao abrir.
- [x] Invalidar as quatro telas dependentes após registros da agenda e importações de pagamentos; registro já invalidava todas as consultas, comportamento preservado.
- [x] 24 testes passaram; abertura e quatro telas conferidas após registros/importação interceptados sem gravações; Orçado 2026 lido como R$ 6.855.976,20.

# Previsão de Boletos
- [x] Registrar nova vigência Línea e valores fixos; antiga intacta, dezembro/2026 R$ 35.000,00 e janeiro/2027 R$ 38.000,00; Orçado R$ 6.855.976,20 e Reforecast 2026 R$ 7.487.576,32 preservados. PDF fica para anexação manual.
- [x] Corrigir eventos de início/aditivo e rótulos específicos; 19 testes passaram, tela/calendário e três páginas do PDF conferidos, Orçado/Reforecast preservados e pendência real listada.
- [x] Criar e testar localmente consulta somente leitura para os semestres de 2027 (9 testes SQL).
- [x] Acrescentar seletor, tabela mensal e lista de alterações sem mudar Valores a Receber (4 testes de agregação).
- [x] Exportar PDF timbrado em paisagem e conferir tela, visualização somente leitura e Orçado 2026 de R$ 6.855.976,20; totais definidos líquidos batem ao centavo com Valores a Receber.
- [x] Registrar aditivo Línea a R$ 38.000,00 após autorização: renovação Realizada, fim 30/11/2029 e degrau 01/12/2027 de R$ 40.000,00 confirmados.

# Evolução do Aluguel
- [ ] Acrescentar funções de leitura e conferir valores e fechamento da composição.
- [ ] Acrescentar os dois blocos com filtros e gráficos, preservando os cartões e tabelas atuais.
- [ ] Testar cálculos e conferir a tela com dados reais, inclusive visualização e tela pequena.

# Controle de Recebimentos
- [x] Aplicar esperado proporcional à saída e controle de recebimentos sem alterar Orçado/Reforecast/Fluxo.
- [x] Substituir grade antiga, incluir composição, receitas avulsas e notas somente leitura.
- [x] Conferir abril–junho ao centavo, NAC agosto 16.516,13 e zero após saída, Orçado 6.855.976,20, visualização Cliente e capturas; 15 testes passaram.
- [ ] Comparar à planilha interna: arquivo não fornecido. Total da grade 7.560.630,20 inclui pendências históricas; diferença para Reforecast não é apenas saída (saídas 111.483,87).

# Cobrança mensal por contrato
- [x] Função loc_cobranca_mensal criada e conferida: novembro 25 emitidos R$ 477.267,86, 4 fora R$ 122.965,79, 2 sem boleto R$ 65.200,00; dezembro 23/4/4 conforme o desenho.
- [x] Grade no Planejamento do Caixa com legenda, cores, destaque do mês, rodapé e 5 testes; conferida no navegador na largura da tela da usuária, sem rolagem.

# Filtro mensal do Detalhe por Unidade
- [x] Filtro compartilhado nos quatro modos; colunas e totais filtrados, 21 testes passando e conferência autenticada de julho/novembro e tela pequena, sem alterar banco.

# IPTU (acompanhamento)
- [x] Criar tabelas, permissões e marcação de parcelas só para administrador; dados de 2026 carregados.
- [x] Nova aba IPTU após Reajustes: quadros, tabela de 46 unidades e marcadores; conferido R$ 102.718,15 à vista, 82/88 parcelas, 6 pendentes, 6 sem registro; marcar/desmarcar testado; 68 testes passaram.

# Natureza dos boletos
- [x] Adicionar classificação por boleto e conferência com tolerância de R$ 2,00.
- [x] Separar Não É Aluguel no planejamento e Realizado, preservando detalhe e reimportação.
- [x] Conferir Compra de cadeiras pela tela: restam NAC e DHL; julho R$ 674.179,93, detalhe R$ 2.844,19 e novembro preservado; 16 testes passaram.

# Multa e Juros no Realizado
- [x] Criar view de encargos sem duplicar pagamentos importados.
- [x] Compartilhar totais entre Fluxo de Caixa e Visão Geral e conferir julho/2026: Multa 132,75, Juros 82,02; acumulado 5.427.073,10 em ambas as telas, inclusive visualização Cliente; outubro aguarda importação.

# Proteção Bitrix
- [ ] Guardar webhook em secret e remover acesso ao valor nas três funções e na tela.
- [ ] Remover registro legado e restringir configurações sensíveis.
- [ ] Verificar status, teste real de conexão e permissões.

# Visual do portal
- [x] Implementar leitura PDF restrita a Admin/Gestor e proposta revisável.
- [x] Implementar aplicação protegida e conferência com valores da base; Orçado conferido em R$ 6.855.976,20.
- [ ] Conferir leitura concluída, revisão, descarte e aplicação: bloqueado por saldo insuficiente na Anthropic; teste real exibiu o erro sem alterar contrato ou arquivo.
- [x] Ajustar Reforecast aos 12 meses contratuais, diferenças e motivos; 18 testes e tela conferidos, preservando os valores retornados pelo banco.
- [x] Aplicar tokens e tipografia do modelo em todo o sistema.
- [x] Ajustar menu, blocos, indicadores e disposição do Zen Tower.
- [x] Conferir telas e navegação com dados reais.

# Zen Tower sem documentos
- [x] Retirar aba, exibição e upload de documentos sem alterar o banco.
- [x] Manter conferência de metragem e importação de pagamentos, rejeitando PDF/ZIP.
- [x] Conferir o portal com dados reais e executar os testes de pagamentos.

# Autenticação Somma MFO
- [x] Trocar os logotipos das três telas claras pela versão escura, mantendo o branco no painel escuro e na sidebar.
- [x] Verificar as três telas de autenticação: logotipos escuros carregados, título Somma MFO e nenhum erro de página.
- [ ] Personalizar os e-mails e o remetente: depende da configuração do domínio e do envio do modelo email_convite_somma.html.
- [ ] Informar os registros DNS reais após a configuração do domínio.
## Orçado 2027 com premissas fixas
- [x] Premissas e projeção no banco; premissas 2027 sugeridas (em edição)
- [x] Ano 2027 no Fluxo de Caixa com faixa de premissas, cores, histórico e Excel
- [ ] PDF do Orçado 2027 com a faixa de premissas
- [ ] Aguardando aprovação da Magaly para congelar o Orçado 2027
