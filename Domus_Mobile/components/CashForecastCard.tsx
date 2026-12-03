import { useCallback, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { buildCashForecast, summarizeCashForecast, type CashForecastChartSource } from "../../shared/financial-intelligence/forecast";
import { parseCentavos, type Centavos, type CapturedFinancialSnapshotV1 } from "../../shared/financial-intelligence";
import { type CashProjectionEntry } from "../../shared/financial-intelligence/cashflow";
import { financialAccountService } from "../services/financialAccountService";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/Card";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Label } from "./ui/Label";

const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string) => value.split("-").reverse().join("/");
function entryName(
  snapshot: CapturedFinancialSnapshotV1,
  entry: CashProjectionEntry,
) {
  if (entry.sourceId === "budget-estimate") return "Orçamento de gastos adicionais";
  const items =
    entry.kind === "income_expected"
      ? snapshot.sources.incomes
      : entry.kind === "statement_due"
        ? snapshot.sources.cards
        : snapshot.sources.expenses;
  const item = items.find((value) => value.id === entry.sourceId);
  const title =
    entry.kind === "statement_due"
      ? item?.nickname || item?.brand
      : item?.description;
  return typeof title === "string" && title
    ? title
    : entry.kind === "income_expected"
      ? "Receita prevista"
      : entry.kind === "statement_due"
        ? "Fatura de cartão"
        : "Despesa prevista";
}
function accountName(snapshot: CapturedFinancialSnapshotV1, id: string) {
  if (snapshot.accounts.status === "unavailable") return "Conta";
  const account = snapshot.accounts.items.find((item) => item.id === id);
  return account ? `${account.name} · ${account.holder}` : "Conta";
}
export function CashForecastCard({ renderChart }: { renderChart: (source: CashForecastChartSource | null) => ReactNode }) {
  const [currentBudget,setCurrentBudget]=useState("");
  const [monthlyBudget,setMonthlyBudget]=useState("");
  const [budget,setBudget]=useState<{currentMonth:Centavos;futureMonth:Centavos}|undefined>();
  const [budgetError,setBudgetError]=useState("");
  const applyBudget=()=>{
    const parse=(value:string)=>parseCentavos((value.trim()||"0").replace(/\s/g,"").replace(/\.(?=.*[,])/g,"").replace(",","."));
    const currentMonth=parse(currentBudget),futureMonth=parse(monthlyBudget);
    if(currentMonth===null||futureMonth===null||currentMonth<0||futureMonth<0){setBudgetError("Informe valores não negativos com até duas casas decimais.");return;}
    setBudget({currentMonth,futureMonth});setBudgetError("");setStress(null);
  };
  const [snapshot, setSnapshot] = useState<CapturedFinancialSnapshotV1 | null>(
      null,
    ),
    [error, setError] = useState(false),
    [expanded, setExpanded] = useState(false),
    [accountsOpen, setAccountsOpen] = useState(false),
    [warningsOpen, setWarningsOpen] = useState(false),
    [stressOpen, setStressOpen] = useState(false),
    [incomeDrop, setIncomeDrop] = useState("0"),
    [expenseRise, setExpenseRise] = useState("0");
  const [stress, setStress] = useState<ReturnType<
      typeof buildCashForecast
    > | null>(null),
    [stressError, setStressError] = useState("");
  useFocusEffect(
    useCallback(() => {
      let active = true;
      financialAccountService
        .snapshot()
        .then((value) => {
          if (active) {
            setSnapshot(value);
            setError(false);
            setStress(null);
          }
        })
        .catch(() => {
          if (active) setError(true);
        });
      return () => {
        active = false;
      };
    }, []),
  );
  let forecast: ReturnType<typeof buildCashForecast> | null = null;
  try {
    if (snapshot) forecast = buildCashForecast(snapshot, undefined, budget);
  } catch {
    /* Show unavailable state. */
  }
  const projected = forecast?.withIncome,
    without = forecast?.withoutIncome,
    text = "text-cardForeground dark:text-cardForegroundDark",
    muted = "text-sm text-mutedForeground dark:text-mutedForegroundDark";
  const months=projected && snapshot && forecast ? summarizeCashForecast(projected,snapshot.referenceDate,forecast.endDate) : [];
  const simulateStress = () => {
    try {
      if (!snapshot) return;
      const incomeReductionPercent = Number(incomeDrop),
        expenseIncreasePercent = Number(expenseRise);
      if (!incomeDrop.trim() || !expenseRise.trim()) throw new Error();
      setStress(
        buildCashForecast(snapshot, {
          incomeReductionPercent,
          expenseIncreasePercent,
        }, budget),
      );
      setStressError("");
    } catch {
      setStress(null);
      setStressError("Informe percentuais inteiros entre 0 e 100.");
    }
  };
  const chartSource = projected && snapshot && forecast
    ? { referenceDate: snapshot.referenceDate, endDate: forecast.endDate, projection: projected, months }
    : null;
  const card = (
    <Card>
      <CardHeader>
        <CardTitle>Projeção de caixa</CardTitle>
      </CardHeader>
      <CardContent className="gap-4">
        {error || (snapshot && !forecast) ? (
          <Text className={text}>
            Não foi possível montar a projeção. Confira seus lançamentos e tente
            novamente.
          </Text>
        ) : !snapshot ? (
          <Text className={text}>Carregando projeção...</Text>
        ) : !projected || !without ? (
          <Text className={text}>
            Cadastre uma conta com saldo para começar a projetar.
          </Text>
        ) : (
          <>
            <Text className={muted}>
              De {date(snapshot.referenceDate)} até {date(forecast!.endDate)} ·
              Estimativa parcial
            </Text>
            <Text className={muted}>Saldo atual + recebimentos pendentes − pagamentos pendentes. Valores já movimentados não são somados novamente.</Text>
            <View className="gap-2">{[{label:"Saldo atual nas contas",value:projected.initialBalance,help:"Dinheiro registrado hoje",tone:"trust"},{label:"Saldo previsto no fim deste mês",value:months[0]?.closing??projected.initialBalance,help:"Com as receitas previstas deste mês",tone:"income"},{label:"Menor saldo previsto",value:projected.minimumBalance,help:`Em ${date(projected.minimumDate)}`,tone:"investment"}].map(item=><View key={item.label} className={`rounded-xl border border-t-4 border-border dark:border-borderDark p-4 ${item.value<0?"border-t-red-500 bg-red-500/5":item.tone==="trust"?"border-t-blue-500 bg-blue-500/5":item.tone==="income"?"border-t-emerald-500 bg-emerald-500/5":"border-t-amber-500 bg-amber-500/5"}`}><Text className={muted}>{item.label}</Text><Text className={`text-xl font-bold ${item.value<0?"text-red-600 dark:text-red-400":item.tone==="trust"?"text-blue-600 dark:text-blue-400":item.tone==="income"?"text-emerald-600 dark:text-emerald-400":"text-amber-700 dark:text-amber-400"}`}>{money(item.value)}</Text><Text className={muted}>{item.help}</Text></View>)}</View>
            <View className="rounded-xl border-l-4 border-amber-500 bg-amber-500/5 p-4 gap-2"><Text className={`${text} font-bold`}>Gastos cotidianos futuros podem estar faltando.</Text><Text className={muted}>A projeção usa apenas cadastros e o orçamento adicional informado abaixo. Novas compras de mercado, combustível e outros gastos não são repetidas automaticamente. O saldo previsto não é dinheiro livre para gastar. Aportes e resgates de investimentos não entram na estimativa. Pendências vencidas ou sem data podem ficar de fora; confira os avisos abaixo.</Text><Text className={muted}>No mesmo dia, as saídas são simuladas antes das receitas; o menor saldo pode ocorrer antes do recebimento do próprio dia.</Text></View>
            <View className="gap-3 rounded-xl border border-border dark:border-borderDark p-3"><Text className={`${text} font-semibold`}>Gastos adicionais ainda não cadastrados</Text><Text className={muted}>Orçamento temporário desta tela. Informe apenas o que falta nas saídas cadastradas, para evitar duplicidade. Por prudência, o restante deste mês sai hoje; os demais valores saem no primeiro dia de cada mês.</Text><Label>Restante deste mês (R$)</Label><Input accessibilityLabel="Gastos adicionais no restante deste mês" keyboardType="decimal-pad" value={currentBudget} onChangeText={setCurrentBudget} placeholder="0,00"/><Label>Cada mês seguinte (R$)</Label><Input accessibilityLabel="Gastos adicionais por mês futuro" keyboardType="decimal-pad" value={monthlyBudget} onChangeText={setMonthlyBudget} placeholder="0,00"/><Button onPress={applyBudget}>Aplicar orçamento à projeção</Button>{budget&&<Button variant="outline" onPress={()=>{setBudget(undefined);setCurrentBudget("");setMonthlyBudget("");setBudgetError("");setStress(null);}}>Remover orçamento</Button>}{!!budgetError&&<Text accessibilityRole="alert" className={text}>{budgetError}</Text>}</View>
            <View className="gap-3"><Text className="font-semibold text-blue-600 dark:text-blue-400">Evolução mês a mês</Text><Text className={muted}>O mês atual parte de hoje. Entradas são previstas, não garantidas.</Text>{months.map(row=><View key={row.month} className="rounded-xl border border-border dark:border-borderDark p-3 gap-1"><Text className={`${text} font-bold`}>{row.month.split("-").reverse().join("/")}</Text><Text className={text}>Saldo inicial: {money(row.opening)}</Text><Text className="text-emerald-700 dark:text-emerald-400">Entradas previstas: {money(row.income)}</Text><Text className="text-red-600 dark:text-red-400">Saídas cadastradas: {money(row.commitments)}</Text><Text className="text-amber-700 dark:text-amber-400">Gastos adicionais: {budget?money(row.budget):"Não estimados"}</Text><Text className={`mt-2 rounded-lg p-2 font-bold ${row.closing<0?"bg-red-500/10 text-red-600 dark:text-red-400":"bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"}`}>Saldo final previsto: {money(row.closing)}</Text></View>)}</View>
            <Text className={text}>Saldo previsto em {date(forecast!.endDate)}: {money(projected.projectedBalance)}. Depende de receber as receitas e de cadastrar ou estimar todos os gastos.</Text>
            <Text className={muted}>Cenário de segurança: sem novos recebimentos, pagando as saídas previstas{budget?" e o orçamento adicional":""}, o saldo ao fim do período seria {money(without.projectedBalance)}.</Text>
            <View className="gap-2">
              <Text className={`${text} font-semibold`}>
                Próximos lançamentos · {projected.entries.length} no período
              </Text>
              {projected.entries.length === 0 ? (
                <Text className={muted}>
                  Nenhum lançamento com data incluído.
                </Text>
              ) : (
                (expanded
                  ? projected.entries
                  : projected.entries.slice(0, 5)
                ).map((entry) => (
                  <View
                    key={entry.id}
                    className="flex-row items-center justify-between border-b border-border py-2 dark:border-borderDark"
                  >
                    <View className="flex-1 pr-2">
                      <Text className={`${text} font-medium`}>
                        {entryName(snapshot, entry)}
                      </Text>
                      <Text className={muted}>
                        {date(entry.date)} ·{" "}
                        {entry.kind === "income_expected"
                          ? "Receita prevista"
                          : entry.kind === "statement_due"
                            ? "Fatura"
                            : "Despesa prevista"}
                      </Text>
                    </View>
                    <Text
                      className={
                        entry.kind === "income_expected"
                          ? "font-bold text-financial-success dark:text-financial-successDark"
                          : "font-bold text-financial-danger dark:text-financial-dangerDark"
                      }
                    >
                      {entry.kind === "income_expected" ? "+" : "−"}{" "}
                      {money(entry.remaining)}
                    </Text>
                  </View>
                ))
              )}
              {projected.entries.length > 5 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setExpanded(!expanded)}
                >
                  <Text className="font-semibold text-financial-trust dark:text-financial-trustDark">
                    {expanded
                      ? "Mostrar menos"
                      : `Ver mais ${projected.entries.length - 5} lançamentos`}
                  </Text>
                </Pressable>
              )}
            </View>
            <View className="rounded-xl border border-border p-3 dark:border-borderDark">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: accountsOpen }}
                onPress={() => setAccountsOpen(!accountsOpen)}
              >
                <Text className={`${text} font-semibold`}>
                  Saldos por conta {accountsOpen ? "−" : "+"}
                </Text>
              </Pressable>
              {accountsOpen && (
                <View className="mt-2 gap-1">
                  <Text className={muted}>
                    A estimativa por conta inclui somente lançamentos com conta
                    definida.
                  </Text>
                  {projected.byAccount.map((account) => (
                    <Text className={text} key={account.accountId}>
                      {accountName(snapshot, account.accountId)}:{" "}
                      {money(account.initialBalance)} hoje ·{" "}
                      {money(account.projectedBalance)} estimados
                    </Text>
                  ))}
                </View>
              )}
            </View>
            <View className="rounded-xl border border-border p-3 dark:border-borderDark">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: stressOpen }}
                onPress={() => setStressOpen(!stressOpen)}
              >
                <Text className={`${text} font-semibold`}>
                  Testar cenário de estresse {stressOpen ? "−" : "+"}
                </Text>
              </Pressable>
              {stressOpen && (
                <View className="mt-3 gap-3">
                  <Text className={muted}>
                    Hipótese aplicada somente aos valores futuros pendentes:
                    reduza receitas e/ou aumente todas as saídas previstas.
                  </Text>
                  <View>
                    <Label>Redução das receitas (%)</Label>
                    <Input
                      value={incomeDrop}
                      keyboardType="numeric"
                      onChangeText={(value) => {
                        setIncomeDrop(value);
                        setStress(null);
                      }}
                    />
                  </View>
                  <View>
                    <Label>Aumento das saídas (%)</Label>
                    <Input
                      value={expenseRise}
                      keyboardType="numeric"
                      onChangeText={(value) => {
                        setExpenseRise(value);
                        setStress(null);
                      }}
                    />
                  </View>
                  <Button onPress={simulateStress}>Calcular cenário</Button>
                  {!!stressError && (
                    <Text accessibilityRole="alert" className={text}>
                      {stressError}
                    </Text>
                  )}
                  {!!stress?.withIncome && (
                    <Text className={text}>
                      Saldo estimado:{" "}
                      {money(stress.withIncome.projectedBalance)} · menor saldo:{" "}
                      {money(stress.withIncome.minimumBalance)}
                    </Text>
                  )}
                </View>
              )}
            </View>
            <View className="rounded-xl border border-border p-3 dark:border-borderDark">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: warningsOpen }}
                onPress={() => setWarningsOpen(!warningsOpen)}
              >
                <Text className={`${text} font-semibold`}>
                  Projeção parcial · confira as informações{" "}
                  {warningsOpen ? "−" : "+"}
                </Text>
              </Pressable>
              {warningsOpen && (
                <Text className={`${muted} mt-2`}>
                  {projected.warnings.join(" ")}
                </Text>
              )}
            </View>
          </>
        )}
      </CardContent>
    </Card>
  );
  return <>{card}{renderChart(chartSource)}</>;
}
