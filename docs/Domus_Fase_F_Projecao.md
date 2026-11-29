# Domus — fase F: início do cálculo de caixa

O primeiro componente da fase F é uma função pura compartilhada, `projectCashFlow`, que recebe saldos atuais, obrigações e receitas previstas já identificadas, movimentações efetivas, período e escolha de incluir ou não as receitas futuras. `plannedFromSnapshot` gera parte dessas ocorrências a partir do retrato da fase E. Eles não leem nem gravam dados e ainda não alimentam uma tela.

- Saldos atuais já incluem as movimentações registradas. Cada obrigação prevista é reduzida pelos pagamentos ou recebimentos reais da mesma origem e competência; estornos devolvem a parcela pendente. Compras de cartão não são débitos da conta: o valor que entra neste cálculo é a fatura prevista.
- Calcula o total conjunto, saldos por conta, pontos no tempo e menor saldo. Quando entrada e saída têm a mesma data, simula primeiro as saídas, pois os horários são desconhecidos; isso é uma hipótese conservadora, não uma sequência observada.
- Valores sem data, atrasados ou vinculados a contas inexistentes não entram na projeção e geram aviso. Valores com data mas sem conta entram no total conjunto, com aviso de que a divisão por conta está incompleta. Dados parciais propagam seu aviso; sem saldos, obrigações ou histórico disponíveis não se calcula um saldo futuro.
- A escolha de excluir receitas futuras permite comparar o saldo considerando somente as saídas com o cenário que também inclui receitas previstas. Ela não confirma qualquer recebimento.
- O cálculo exige listas de previsão completas ou explicitamente parciais. Não se deve enviar uma lista vazia para representar dados desconhecidos.

O gerador inicial cobre receitas únicas ou mensais com ajuste por competência e despesas únicas, mensais ou anuais sem cartão, com a distribuição dos centavos nas parcelas. Considera o dia cadastrado da receita como estimativa e sinaliza que a conta de recebimento é desconhecida. A lista é sempre parcial porque não contempla débitos antigos e ainda não inclui faturas. Não considera marcações antigas como pagamentos efetivos; sinaliza que precisam de conferência.

Ainda faltam as faturas e seus ciclos, a apresentação de indicadores e projeções nas três interfaces, o cenário de estresse e o teste do fluxo integrado. A fase E também depende da migração remota. A função não é uma previsão utilizável até essas etapas serem concluídas. Não houve modificação de banco ou de dados.

Para testar em ambiente local a partir da raiz, com as dependências web instaladas:

```sh
./Domus_FrontEnd/domus-frontend/node_modules/.bin/tsc shared/financial-intelligence/index.ts shared/financial-intelligence/cashflow.ts shared/financial-intelligence/planned.ts --target es2020 --module commonjs --strict --outDir /tmp/domus-phase-f-test
DOMUS_FINANCIAL_TEST_MODULE=/tmp/domus-phase-f-test/index.js DOMUS_CASHFLOW_TEST_MODULE=/tmp/domus-phase-f-test/cashflow.js DOMUS_PLANNED_TEST_MODULE=/tmp/domus-phase-f-test/planned.js node --test shared/financial-intelligence/cashflow.test.cjs shared/financial-intelligence/planned.test.cjs
```
