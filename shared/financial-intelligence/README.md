# Base do motor financeiro — fase E

Biblioteca TypeScript sem dependências externas, utilizada pela web, Electron e Expo. O contrato `FinancialSnapshotV1` representa a data de referência, contas e eventos separados por tipo. Valores monetários usam centavos inteiros seguros, sem ponto flutuante nas operações; entrada inválida ou soma fora do limite retorna `null`.

Dados têm estado `complete`, `partial` ou `unavailable`. Uma lista vazia só significa ausência de registros quando sua consulta foi concluída integralmente. `snapshotFromAccounts` é uma base parcial: ela não carrega dados por conta própria e informa que os eventos não estão disponíveis. `accountsFromBalances` aceita apenas uma resposta completa de contas obtida com sucesso; erros de consulta devem ser representados como indisponíveis pelo chamador.

Após aplicar a migração `20261128100000_v2_financial_snapshot.sql`, `financialAccountService.snapshot()` usa uma única consulta autenticada e somente de leitura. Ela retorna as contas, receitas, alterações mensais, despesas, cartões, faturas, movimentações completas, marcações antigas de pagamento e investimentos da identidade autenticada. Os identificadores e valores são transportados como texto; conversões inválidas são rejeitadas. Nenhum dado é gravado ou enviado por este módulo além da consulta à RPC. A montagem das listas acontece em uma única instrução SQL estável, com a mesma visão do banco para todos os conjuntos.

O saldo é atual, não histórico; `referenceDate` é o dia da captura em São Paulo. Os registros brutos ficam em `sources`, com valores decimais como strings para não perder precisão. `events` contém movimentações reais normalizadas, inclusive estornos, e é marcado como parcial porque os eventos previstos ainda não foram gerados. A lista completa de movimentos não transforma marcas antigas de pagamento sem data ou conta em liquidações. O histórico antes do saldo de abertura ou de ajustes não pode ser reconstruído automaticamente. Compras de crédito e pagamentos de fatura são dados diferentes e não podem ser deduzidos duas vezes do caixa. As taxas legadas de investimento não são reinterpretadas.

O contrato não gera recorrências, previsões ou recomendações. A fase F precisa gerar as ocorrências previstas a partir de `sources`, considerar parciais e estornos, e sinalizar lacunas como data, conta, limite, reserva e pagamento anterior desconhecidos. Como a captura devolve todas as linhas em uma resposta, volumes muito grandes podem exigir uma solução consistente de paginação; uma falha não é convertida em lista vazia. A biblioteca não persiste dados pessoais. A consulta só estará disponível no projeto remoto após a aplicação separadamente autorizada da migração.

Para executar os testes isolados a partir da raiz do repositório, com as dependências web instaladas:

```sh
./Domus_FrontEnd/domus-frontend/node_modules/.bin/tsc shared/financial-intelligence/index.ts --target es2020 --module commonjs --strict --outDir /tmp/domus-phase-e-test
DOMUS_FINANCIAL_TEST_MODULE=/tmp/domus-phase-e-test/index.js node --test shared/financial-intelligence/test.cjs
PGLITE_MODULE=/tmp/domus-phase-e-pg/node_modules/@electric-sql/pglite/dist/index.js DOMUS_FINANCIAL_TEST_MODULE=/tmp/domus-phase-e-test/index.js node supabase/tests/financial_snapshot.mjs
```
