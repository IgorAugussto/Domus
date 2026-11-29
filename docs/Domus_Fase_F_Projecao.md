# Domus — fase F: início do cálculo de caixa

O primeiro componente da fase F é uma função pura compartilhada, `projectCashFlow`, que recebe saldos atuais, obrigações e receitas previstas já identificadas, movimentações efetivas, período e escolha de incluir ou não as receitas futuras. Ele não lê dados, não os grava e ainda não alimenta uma tela.

- Saldos atuais já incluem as movimentações registradas. Cada obrigação prevista é reduzida pelos pagamentos ou recebimentos reais da mesma origem e competência; estornos devolvem a parcela pendente. Compras de cartão não são débitos da conta: o valor que entra neste cálculo é a fatura prevista.
- Calcula o total conjunto, saldos por conta, pontos no tempo e menor saldo. Quando entrada e saída têm a mesma data, simula primeiro as saídas, pois os horários são desconhecidos; isso é uma hipótese conservadora, não uma sequência observada.
- Valores sem data, atrasados ou vinculados a contas inexistentes não entram na projeção e geram aviso. Valores com data mas sem conta entram no total conjunto, com aviso de que a divisão por conta está incompleta. Dados parciais propagam seu aviso; sem saldos, obrigações ou histórico disponíveis não se calcula um saldo futuro.
- A escolha de excluir receitas futuras permite comparar o saldo considerando somente as saídas com o cenário que também inclui receitas previstas. Ela não confirma qualquer recebimento.
- O cálculo exige listas de previsão completas ou explicitamente parciais. Não se deve enviar uma lista vazia para representar dados desconhecidos.

Ainda faltam gerar as previsões reais a partir do retrato da fase E, aplicar os ciclos de cartão e recorrências, apresentar indicadores e projeções nas três interfaces, criar o cenário de estresse e testar o fluxo integrado. A fase E também depende da migração remota e do envio dos commits pendentes. A função não é uma previsão utilizável até essas etapas serem concluídas. Não houve modificação de banco ou de dados.

Para testar em ambiente local a partir da raiz, com as dependências web instaladas:

```sh
./Domus_FrontEnd/domus-frontend/node_modules/.bin/tsc shared/financial-intelligence/index.ts shared/financial-intelligence/cashflow.ts --target es2020 --module commonjs --strict --outDir /tmp/domus-phase-f-test
DOMUS_FINANCIAL_TEST_MODULE=/tmp/domus-phase-f-test/index.js DOMUS_CASHFLOW_TEST_MODULE=/tmp/domus-phase-f-test/cashflow.js node --test shared/financial-intelligence/cashflow.test.cjs
```
