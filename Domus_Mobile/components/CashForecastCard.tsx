import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { buildCashForecast } from "../../shared/financial-intelligence/forecast";
import { type CapturedFinancialSnapshotV1 } from "../../shared/financial-intelligence";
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
export function CashForecastCard() {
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
    if (snapshot) forecast = buildCashForecast(snapshot);
  } catch {
    /* Show unavailable state. */
  }
  const projected = forecast?.withIncome,
    without = forecast?.withoutIncome,
    text = "text-cardForeground dark:text-cardForegroundDark",
    muted = "text-sm text-mutedForeground dark:text-mutedForegroundDark";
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
        }),
      );
      setStressError("");
    } catch {
      setStress(null);
      setStressError("Informe percentuais inteiros entre 0 e 100.");
    }
  };
  return (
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
            <View className="gap-2">
              <View className="rounded-xl border border-border p-3 dark:border-borderDark">
                <Text className={muted}>Saldo registrado hoje</Text>
                <Text className={`${text} text-lg font-bold`}>
                  {money(projected.initialBalance)}
                </Text>
                <Text className={muted}>Valor já registrado nas contas</Text>
              </View>
              <View className="rounded-xl border border-border p-3 dark:border-borderDark">
                <Text className={muted}>Após despesas, sem novas receitas</Text>
                <Text className="text-lg font-bold text-financial-danger dark:text-financial-dangerDark">
                  {money(without.projectedBalance)}
                </Text>
              </View>
              <View className="rounded-xl border border-border p-3 dark:border-borderDark">
                <Text className={muted}>Com receitas previstas</Text>
                <Text className="text-lg font-bold text-financial-success dark:text-financial-successDark">
                  {money(projected.projectedBalance)}
                </Text>
                <Text className={muted}>
                  Acumulado estimado até {date(forecast!.endDate)}
                </Text>
              </View>
            </View>
            <View className="rounded-xl bg-financial-trustLight p-3 dark:bg-financial-trustLightDark">
              <Text className={text}>
                Menor saldo estimado com receitas:{" "}
                {money(projected.minimumBalance)} em{" "}
                {date(projected.minimumDate)}. No mesmo dia, as saídas são
                simuladas primeiro.
              </Text>
            </View>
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
}
