import { CashForecastCard } from "../../components/CashForecastCard";
import { useState, useEffect, useCallback } from "react";
import { View, Text, ScrollView, Pressable, ActivityIndicator, useWindowDimensions } from "react-native";
import dayjs from "dayjs";
import { useFocusEffect } from "expo-router";
import { financialAccountService, balanceTotal, type FinancialAccount } from "@/services/financialAccountService";
import { cashForecastChartData } from "../../../shared/financial-intelligence/forecast";
import { Select } from "@/components/ui/Select";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LineChart, PieChart } from "react-native-gifted-charts";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SpendingGoalModal } from "@/components/SpendingGoalModal";
import { costService, type Cost } from "@/services/costService";
import { investmentService, type Investment } from "@/services/investmentService";
import { investmentTypeLabels } from "@/utils/labels/investmentTypeLabels";
import { expenseCategoryLabels } from "@/utils/labels/expenseCategoryLabels";

const SPENDING_GOAL_KEY = "domus.spendingGoal";

const currency = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const PIE_PALETTE = ["#ef4444", "#f59e0b", "#3b82f6", "#10b981", "#94a3b8"];
const INVESTMENT_PALETTE = ["#3b82f6", "#8b5cf6", "#06b6d4", "#f59e0b", "#10b981"];

function errorDetails(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  if (error && typeof error === "object") {
    const value = error as Record<string, unknown>;
    return {
      message: value.message,
      code: value.code,
      details: value.details,
      hint: value.hint,
      status: value.status,
    };
  }
  return { value: String(error) };
}

export default function DashboardScreen() {
  const { width } = useWindowDimensions();
  const chartWidth = width - 32 - 48; // padding da tela + padding do card

  const [accountBalances, setAccountBalances] = useState<FinancialAccount[] | null>(null);
  const [accountError, setAccountError] = useState(false);
  const [costs, setCosts] = useState<Cost[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"ANUAL" | "MENSAL">("ANUAL");

  const [selectedMonth, setSelectedMonth] = useState(() => dayjs().format("YYYY-MM"));
  const [selectedYear, setSelectedYear] = useState(() => dayjs().year());


  const [showGoalModal, setShowGoalModal] = useState(false);
  const [spendingGoal, setSpendingGoal] = useState(0);
  const [showGoalLine, setShowGoalLine] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    financialAccountService.list().then((items) => { if (active) { setAccountBalances(items); setAccountError(false); } }).catch(() => { if (active) setAccountError(true); });
    return () => { active = false; };
  }, []));
  const accountTotal = accountBalances === null ? null : balanceTotal(accountBalances);

  useEffect(() => {
    Promise.all([costService.getAll(), investmentService.getAll(), AsyncStorage.getItem(SPENDING_GOAL_KEY)])
      .then(([expenses, portfolio, savedGoal]) => {
        setCosts(expenses);
        setInvestments(portfolio);
        if (savedGoal) {
          setSpendingGoal(Number(savedGoal));
          setShowGoalLine(true);
        }
      })
      .catch((error) => console.error("Erro ao carregar dados do dashboard:", errorDetails(error)))
      .finally(() => setLoading(false));
  }, []);

  const handleSaveGoal = async (goal: number) => {
    setSpendingGoal(goal);
    setShowGoalLine(true);
    setShowGoalModal(false);
    await AsyncStorage.setItem(SPENDING_GOAL_KEY, goal.toString());
  };

  const handleToggleGoal = async () => {
    if (showGoalLine) {
      setShowGoalLine(false);
      setSpendingGoal(0);
      await AsyncStorage.removeItem(SPENDING_GOAL_KEY);
    } else {
      setShowGoalModal(true);
    }
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-slate-900">
        <ActivityIndicator size="large" />
        <Text className="mt-4 text-mutedForeground dark:text-mutedForegroundDark">
          Carregando seu dashboard financeiro...
        </Text>
      </View>
    );
  }

  const categoryTotals: Record<string, number> = {};
  costs.forEach((c) => {
    if (!c.category) return;
    categoryTotals[c.category] = (categoryTotals[c.category] || 0) + Number(c.value);
  });

  const expenseCategoryPie = Object.entries(categoryTotals).map(([name, value], i) => ({
    value,
    color: PIE_PALETTE[i % PIE_PALETTE.length],
    text: expenseCategoryLabels[name] ?? name,
  }));

  const investmentTypeTotals: Record<string, number> = {};
  investments.forEach((inv) => {
    if (!inv.typeInvestments) return;
    investmentTypeTotals[inv.typeInvestments] =
      (investmentTypeTotals[inv.typeInvestments] || 0) + Number(inv.value);
  });

  const investmentPie = Object.entries(investmentTypeTotals).map(([name, value], i) => ({
    value,
    color: INVESTMENT_PALETTE[i % INVESTMENT_PALETTE.length],
    text: investmentTypeLabels[name] ?? name,
  }));

  return (
    <View className="flex-1 bg-white dark:bg-slate-900">
      <ScrollView contentContainerClassName="gap-4 p-4 pb-28" keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Visão geral" subtitle="Acompanhe a saúde das suas finanças" icon="pie-chart" />

        <CashForecastCard renderChart={(source) => {
          const currentYear = Number(source?.referenceDate.slice(0, 4) ?? dayjs().year());
          const years = [currentYear, currentYear + 1];
          const yearData = cashForecastChartData(source, selectedYear);
          const chartData = activeTab === "ANUAL" ? yearData : cashForecastChartData(source, selectedYear, selectedMonth);
          const firstPoint = chartData.findIndex((point) => point.income !== null);
          const pointCount = chartData.filter((point) => point.income !== null).length;
          const incomeLine = chartData.map(({ period, income }, index) => ({
            value: income ?? undefined,
            label: activeTab === "ANUAL" ? period.slice(5) : index % 5 === 0 ? period.slice(8) : "",
          }));
          const expensesLine = chartData.map(({ expenses }) => ({ value: expenses ?? undefined }));
          const changeYear = (value: string) => {
            setSelectedYear(Number(value));
            setSelectedMonth(source?.months.find(({ month }) => month.startsWith(value + "-"))?.month ?? `${value}-01`);
          };
          return (
            <>
              <Card><CardHeader><CardTitle>Saldo conjunto registrado</CardTitle></CardHeader><CardContent>
                <Text className="text-cardForeground dark:text-cardForegroundDark">{accountError ? "Não foi possível carregar o saldo." : accountBalances === null ? "Carregando..." : accountBalances.length === 0 ? "Nenhuma conta cadastrada." : accountTotal === null ? "Total indisponível" : currency(accountTotal)}</Text>
                <Text className="mt-1 text-sm text-mutedForeground dark:text-mutedForegroundDark">Inclui os pagamentos e recebimentos registrados em Movimentações.</Text>
              </CardContent></Card>

              <View className="flex-row gap-2">
                <Pressable
                  onPress={() => setActiveTab("ANUAL")}
                  className={`flex-1 items-center rounded-lg py-2 ${activeTab === "ANUAL" ? "bg-financial-trust dark:bg-financial-trustDark" : "bg-card dark:bg-cardDark border border-border dark:border-borderDark"}`}
                >
                  <Text className={activeTab === "ANUAL" ? "text-white font-semibold" : "text-cardForeground dark:text-cardForegroundDark"}>
                    Anual
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setActiveTab("MENSAL")}
                  className={`flex-1 items-center rounded-lg py-2 ${activeTab === "MENSAL" ? "bg-financial-trust dark:bg-financial-trustDark" : "bg-card dark:bg-cardDark border border-border dark:border-borderDark"}`}
                >
                  <Text className={activeTab === "MENSAL" ? "text-white font-semibold" : "text-cardForeground dark:text-cardForegroundDark"}>
                    Mensal
                  </Text>
                </Pressable>
              </View>

              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>{activeTab === "ANUAL" ? "Visão Anual" : "Visão Mensal"}</CardTitle>
                  <Button
                    size="sm"
                    variant={showGoalLine ? "default" : "outline"}
                    onPress={handleToggleGoal}
                    className={showGoalLine ? "bg-cyan-500" : undefined}
                  >
                    {showGoalLine ? "Meta Ativa" : "Definir Meta"}
                  </Button>
                </CardHeader>
                <CardContent>
                  <View className="mb-3 flex-row flex-wrap gap-2">
                    <View className="min-w-28 flex-1">
                      <Text className="mb-1 text-xs text-mutedForeground dark:text-mutedForegroundDark">Ano</Text>
                      <Select value={String(selectedYear)} onValueChange={changeYear} options={years.map((year) => ({ label: String(year), value: String(year) }))} />
                    </View>
                    {activeTab === "MENSAL" && (
                      <View className="min-w-28 flex-1">
                        <Text className="mb-1 text-xs text-mutedForeground dark:text-mutedForegroundDark">Mês</Text>
                        <Select value={selectedMonth} onValueChange={setSelectedMonth} options={yearData.map(({ period }) => ({ label: dayjs(period + "-01").format("MM/YYYY"), value: period }))} />
                      </View>
                    )}
                  </View>
                  <Text className="mb-2 text-xs text-mutedForeground dark:text-mutedForegroundDark">
                    Entradas e saídas pendentes da Projeção de caixa. Períodos fora da projeção ficam em branco.
                  </Text>
                  <Text className="mb-2 text-xs text-mutedForeground dark:text-mutedForegroundDark">
                    <Text className="text-financial-income dark:text-financial-incomeDark">● Entradas previstas</Text>{"  "}
                    <Text className="text-financial-danger dark:text-financial-dangerDark">● Saídas previstas</Text>
                  </Text>
                  {showGoalLine && spendingGoal > 0 && (
                    <Text className="text-xs mb-2 text-cyan-600 dark:text-cyan-400">
                      Meta mensal de gastos: {currency(spendingGoal)}
                    </Text>
                  )}

                  {!source || pointCount === 0 ? (
                    <Text className="py-4 text-sm text-mutedForeground dark:text-mutedForegroundDark">
                      {source ? "Este período está fora da Projeção de caixa." : "Aguardando dados da Projeção de caixa."}
                    </Text>
                  ) : (
                      <LineChart
                        key={activeTab === "ANUAL" ? selectedYear : selectedMonth}
                      data={incomeLine}
                      data2={expensesLine}
                      areaChart
                      areaChart2
                      color="#10b981"
                      color2="#ef4444"
                      startFillColor="#10b981"
                      startFillColor2="#ef4444"
                      endFillColor="#10b981"
                      endFillColor2="#ef4444"
                      startOpacity={0.3}
                      endOpacity={0.02}
                      thickness={2}
                      hideDataPoints={pointCount !== 1}
                      showDataPointsForMissingValues={false}
                      extrapolateMissingValues={false}
                      interpolateMissingValues={false}
                        spacing={activeTab === "ANUAL" ? 47 : 24}
                        scrollToIndex={firstPoint}
                      curved
                      width={chartWidth}
                      height={220}
                      yAxisTextStyle={{ color: "#94a3b8", fontSize: 10 }}
                      xAxisLabelTextStyle={{ color: "#94a3b8", fontSize: 9 }}
                      noOfSections={4}
                      rulesColor="#e2e8f0"
                    />
                  )}

                  {activeTab === "ANUAL" && source && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3">
                      <View className="flex-row gap-2">
                        {yearData.map(({ period: label }) => (
                          <Pressable
                            key={label}
                            onPress={() => setSelectedMonth(label)}
                            className={`px-3 py-1.5 rounded-lg border ${selectedMonth === label ? "bg-financial-trust border-financial-trust" : "border-border dark:border-borderDark"}`}
                          >
                            <Text className={selectedMonth === label ? "text-white text-xs font-semibold" : "text-xs text-cardForeground dark:text-cardForegroundDark"}>
                              {label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </ScrollView>
                  )}
                </CardContent>
              </Card>
            </>
          );
        }} />

        {expenseCategoryPie.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Despesas por Categoria</CardTitle>
            </CardHeader>
            <CardContent className="items-center">
              <PieChart data={expenseCategoryPie} radius={90} showText textColor="#fff" textSize={11} />
              <PieLegend items={expenseCategoryPie} />
            </CardContent>
          </Card>
        )}

        {investmentPie.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Alocação de Investimentos</CardTitle>
            </CardHeader>
            <CardContent className="items-center">
              <PieChart data={investmentPie} radius={90} showText textColor="#fff" textSize={11} />
              <PieLegend items={investmentPie} />
            </CardContent>
          </Card>
        )}
      </ScrollView>

      <SpendingGoalModal
        open={showGoalModal}
        currentGoal={spendingGoal}
        onSave={handleSaveGoal}
        onCancel={() => setShowGoalModal(false)}
      />
    </View>
  );
}

function PieLegend({ items }: { items: { color?: string; text?: string; value: number }[] }) {
  return (
    <View className="flex-row flex-wrap justify-center gap-x-4 gap-y-1 mt-3">
      {items.map((item) => (
        <View key={item.text} className="flex-row items-center gap-1.5">
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.color }} />
          <Text className="text-xs text-cardForeground dark:text-cardForegroundDark">
            {item.text}: {currency(item.value)}
          </Text>
        </View>
      ))}
    </View>
  );
}
