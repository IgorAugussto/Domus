# Domus — fase F: início do cálculo de caixa

O cálculo compartilhado `projectCashFlow` recebe saldos atuais, obrigações e receitas previstas, movimentações efetivas, período e escolha de incluir ou não as receitas futuras. `plannedFromSnapshot` gera as ocorrências a partir do retrato da fase E. O dashboard das três versões mostra uma estimativa parcial para seis meses, com e sem receitas previstas.

- Saldos atuais já incluem as movimentações registradas. Cada obrigação prevista é reduzida pelos pagamentos ou recebimentos reais da mesma origem e competência; estornos devolvem a parcela pendente. Compras de cartão não são débitos da conta: o valor que entra neste cálculo é a fatura prevista.
- Calcula o total conjunto, saldos por conta, pontos no tempo e menor saldo. Quando entrada e saída têm a mesma data, simula primeiro as saídas, pois os horários são desconhecidos; isso é uma hipótese conservadora, não uma sequência observada.
- Valores sem data, atrasados ou vinculados a contas inexistentes não entram na projeção e geram aviso. Valores com data mas sem conta entram no total conjunto, com aviso de que a divisão por conta está incompleta. Dados parciais propagam seu aviso; sem saldos, obrigações ou histórico disponíveis não se calcula um saldo futuro.
- A escolha de excluir receitas futuras permite comparar o saldo considerando somente as saídas com o cenário que também inclui receitas previstas. Ela não confirma qualquer recebimento.
- O cálculo exige listas de previsão completas ou explicitamente parciais. Não se deve enviar uma lista vazia para representar dados desconhecidos.

O gerador cobre receitas únicas ou mensais com ajuste por competência, despesas únicas, mensais ou anuais e faturas de cartão, com distribuição dos centavos nas parcelas. Compras no dia do fechamento vão para a fatura seguinte; vencimento em dia igual ou anterior ao fechamento é estimado no mês seguinte. Quando há valor informado pelo banco, ele é usado no lugar da soma das compras e diferenças são sinalizadas. A função considera o dia cadastrado da receita como estimativa e informa quando a conta de recebimento ou pagamento da fatura é desconhecida. A lista é parcial porque não contempla pendências antigas de forma completa; marcações antigas não são tratadas como pagamentos efetivos.

O saldo projetado é uma estimativa parcial, não uma garantia: data e conta podem estar ausentes, valores vencidos são excluídos e identificados, e aportes e resgates não são projetados. O dashboard permite testar uma redução de receitas e um aumento das saídas pendentes, informados pelo usuário; isso é uma hipótese, não uma probabilidade. Ainda faltam indicadores adicionais e teste em dispositivo Android e Electron. Não houve modificação de banco ou de dados nesta etapa.

Para testar em ambiente local a partir da raiz, com as dependências web instaladas:

```sh
./Domus_FrontEnd/domus-frontend/node_modules/.bin/tsc shared/financial-intelligence/index.ts shared/financial-intelligence/cashflow.ts shared/financial-intelligence/planned.ts shared/financial-intelligence/forecast.ts --target es2020 --module commonjs --strict --outDir /tmp/domus-phase-f-test
DOMUS_FINANCIAL_TEST_MODULE=/tmp/domus-phase-f-test/index.js DOMUS_CASHFLOW_TEST_MODULE=/tmp/domus-phase-f-test/cashflow.js DOMUS_PLANNED_TEST_MODULE=/tmp/domus-phase-f-test/planned.js DOMUS_FORECAST_TEST_MODULE=/tmp/domus-phase-f-test/forecast.js node --test shared/financial-intelligence/cashflow.test.cjs shared/financial-intelligence/planned.test.cjs
```
