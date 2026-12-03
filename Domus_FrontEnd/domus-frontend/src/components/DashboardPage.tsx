import { CashForecastCard } from "./CashForecastCard";
import { cashForecastChartData } from "../../../../shared/financial-intelligence/forecast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui-components/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../ui-components/card";
import {
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { Target } from "lucide-react";
import dayjs from "dayjs";
import type { Cost } from "../service/costService";
import type { Investment } from "../service/investmentService";
import { costService } from "../service/costService";
import { investmentService } from "../service/investmentService";
import { financialAccountService, balanceTotal, type FinancialAccount } from "../service/financialAccountService";
import { useState, useEffect, useMemo } from "react";
import { investmentTypeLabels } from "../utils/labels/investmentTypeLabels";
import { expenseCategoryLabels } from "../utils/labels/expenseCategoryLabels";
import { SpendingGoalModal } from "./SpendingGoalModal";
import { Button } from "../ui-components/button";

export function DashboardPage() {
  const [accountBalances, setAccountBalances] = useState<FinancialAccount[] | null>(null);
  const [accountError, setAccountError] = useState(false);
  const [costs, setCosts] = useState<Cost[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"ANUAL" | "MENSAL">("ANUAL");

  const [selectedYear, setSelectedYear] = useState(() => dayjs().year());
  const [selectedMonth, setSelectedMonth] = useState(() => dayjs().format("YYYY-MM"));

  // Estados para a meta de gastos
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [spendingGoal, setSpendingGoal] = useState<number>(0);
  const [showGoalLine, setShowGoalLine] = useState<boolean>(() => {
    return localStorage.getItem("spendingGoal") !== null;
  });

  useEffect(() => { financialAccountService.list().then(setAccountBalances).catch(() => setAccountError(true)); }, []);
  const accountTotal = accountBalances === null ? null : balanceTotal(accountBalances);

  const totalInvestments = useMemo(() => {
    return investments.reduce((acc, inv) => acc + Number(inv.value), 0);
  }, [investments]);

  useEffect(() => {
    Promise.all([costService.getAll(), investmentService.getAll()])
      .then(([expenses, portfolio]) => {
        setCosts(expenses);
        setInvestments(portfolio);
      })
      .catch((error) => console.error("Erro ao carregar dados do dashboard:", error))
      .finally(() => setLoading(false));
    const savedGoal = localStorage.getItem("spendingGoal");
    if (savedGoal) setSpendingGoal(Number(savedGoal));
  }, []);

  // Funções para gerenciar a meta de gastos
  const handleSaveGoal = (goal: number) => {
    setSpendingGoal(goal);
    setShowGoalLine(true);
    setShowGoalModal(false);
    localStorage.setItem("spendingGoal", goal.toString());
  };

  const handleToggleGoal = () => {
    if (showGoalLine) {
      setShowGoalLine(false);
      localStorage.removeItem("spendingGoal"); 
      setSpendingGoal(0); 
    } else {
      setShowGoalModal(true);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-2xl">Carregando seu dashboard financeiro...</p>
      </div>
    );
  }

  const categoryTotals: Record<string, number> = {};
  costs.forEach((c) => {
    if (!c.category) return;
    categoryTotals[c.category] = (categoryTotals[c.category] || 0) + c.value;
  });

  const palette = [
    "var(--financial-danger)",
    "var(--financial-investment)",
    "var(--financial-trust)",
    "var(--financial-success)",
    "var(--financial-neutral)",
  ];

  const expenseCategories = Object.entries(categoryTotals).map(
    ([name, value], i) => {
      const safeI = Number.isFinite(i) ? i : 0;

      return {
        name,
        value,
        color: palette[safeI % palette.length],
      };
    },
  );

  const investmentTypes: Record<string, number> = {};
  investments.forEach((i) => {
    if (!i.typeInvestments) return;

    investmentTypes[i.typeInvestments] =
      (investmentTypes[i.typeInvestments] || 0) + i.value;
  });

  const colors = ["#3b82f6", "#8b5cf6", "#06b6d4", "#f59e0b", "#10b981"];

  const investmentPortfolio = Object.entries(investmentTypes).map(
    ([name, value]) => {
      const percentage =
        totalInvestments > 0
          ? ((value / totalInvestments) * 100).toFixed(0)
          : "0";

      const index = Object.keys(investmentTypes).indexOf(name);
      const safeIndex = index >= 0 ? index : 0;

      return {
        name,
        value: Number(percentage),
        color: colors[safeIndex % colors.length],
      };
    },
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <div
          className="p-2 rounded-lg"
          style={{ backgroundColor: "var(--financial-trust-light)" }}
        >
          <Target
            className="h-6 w-6"
            style={{ color: "var(--financial-trust)" }}
          />
        </div>
        <h1
          className="text-3xl font-bold"
          style={{ color: "var(--financial-trust)" }}
        >
          Dashboard Financeiro
        </h1>
      </div>

      <CashForecastCard renderChart={(source) => {
        const currentYear = Number(source?.referenceDate.slice(0, 4) ?? dayjs().year());
        const years = [currentYear, currentYear + 1];
        const yearData = cashForecastChartData(source, selectedYear);
        const chartData = activeTab === "ANUAL" ? yearData : cashForecastChartData(source, selectedYear, selectedMonth);
        const pointCount = chartData.filter((point) => point.income !== null).length;
        const hasPoints = pointCount > 0;
        const singlePoint = pointCount === 1;
        const changeYear = (value: string) => {
          setSelectedYear(Number(value));
          setSelectedMonth(source?.months.find(({ month }) => month.startsWith(value + "-"))?.month ?? `${value}-01`);
        };
        return (
          <>
            <Card><CardHeader><CardTitle>Saldo conjunto registrado</CardTitle></CardHeader><CardContent>
              <p>{accountError ? "Não foi possível carregar o saldo." : accountBalances === null ? "Carregando..." : accountBalances.length === 0 ? "Nenhuma conta cadastrada." : accountTotal === null ? "Total indisponível" : accountTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
              <p className="mt-1 text-sm">Inclui os pagamentos e recebimentos registrados em Movimentações.</p>
            </CardContent></Card>

            <div className="dashboard-tabs">
              <button
                className={`dashboard-tab ${
                  activeTab === "ANUAL" ? "active" : "tab"
                }`}
                onClick={() => setActiveTab("ANUAL")}
              >
                Anual
              </button>

              <button
                className={`dashboard-tab ${
                  activeTab === "MENSAL" ? "active" : "tab"
                }`}
                onClick={() => setActiveTab("MENSAL")}
              >
                Mensal
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-1 gap-6">
              <Card
                style={{ background: "var(--card)", borderColor: "var(--border)" }}
              >
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <CardTitle style={{ color: "var(--card-foreground)" }}>
                      {activeTab === "ANUAL"
                        ? "Visão Financeira Anual"
                        : "Visão Financeira Mensal"}
                    </CardTitle>

                    <div className="flex flex-wrap items-center gap-2">
                      <Select value={String(selectedYear)} onValueChange={changeYear}>
                        <SelectTrigger aria-label="Ano da projeção" className="w-auto"><SelectValue /></SelectTrigger>
                        <SelectContent>{years.map((year) => <SelectItem key={year} value={String(year)}>{year}</SelectItem>)}</SelectContent>
                      </Select>
                      {activeTab === "MENSAL" && (
                        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                          <SelectTrigger aria-label="Mês da projeção" className="w-auto"><SelectValue /></SelectTrigger>
                          <SelectContent>{yearData.map(({ period }) => <SelectItem key={period} value={period}>{dayjs(period + "-01").format("MM/YYYY")}</SelectItem>)}</SelectContent>
                        </Select>
                      )}
                    <Button
                      onClick={handleToggleGoal}
                      className="cursor-pointer"
                      variant={showGoalLine ? "default" : "outline"}
                      size="sm"
                      style={
                        showGoalLine
                          ? {
                              background: "#06b6d4",
                              color: "white",
                            }
                          : {}
                      }
                    >
                      <Target className="h-4 w-4 mr-2" />
                      {showGoalLine ? "Meta Ativa" : "Definir Meta"}
                    </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent>
                  <p className="mb-3 text-sm text-muted-foreground">
                    Entradas e saídas pendentes da Projeção de caixa. Períodos fora da projeção ficam em branco.
                  </p>
                  {source && <ResponsiveContainer width="100%" height={300}>
                    <AreaChart
                      data={chartData}
                      tabIndex={-1}
                      onMouseDown={(_data, event) => {
                        event.preventDefault();
                      }}
                      onClick={(data) => {
                        if (activeTab !== "ANUAL") return;

                        const month = data?.activeLabel;
                        if (!month) return;

                        setSelectedMonth(String(month));
                      }}
                    >
                      <CartesianGrid stroke="var(--border)" />

                      <XAxis
                        dataKey="period"
                        stroke="var(--muted-foreground)"
                        tickFormatter={(period: string) => activeTab === "ANUAL" ? period.slice(5) : period.slice(8)}
                      />

                      <YAxis stroke="var(--muted-foreground)" />

                      <Legend />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          color: "var(--card-foreground)",
                        }}
                        formatter={(value: number, name: string) => [
                          value.toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          }),
                          name,
                        ]}
                      />

                      {/* Linha de meta de gastos */}
                      {showGoalLine && spendingGoal > 0 && (
                        <ReferenceLine
                          y={spendingGoal}
                          stroke="#06b6d4"
                          strokeDasharray="5 5"
                          strokeWidth={2}
                          label={{
                            value: `Meta: ${spendingGoal.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}`,
                            position: "insideTopRight",
                            fill: "#06b6d4",
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        />
                      )}

                      <Area
                        type="monotone"
                        dataKey="income"
                        name="Entradas previstas"
                        dot={singlePoint}
                        stroke="var(--chart-1)"
                        fill="var(--chart-1)"
                        fillOpacity={0.6}
                      />

                      <Area
                        type="monotone"
                        dataKey="expenses"
                        name="Saídas previstas"
                        dot={singlePoint}
                        stroke="var(--chart-2)"
                        fill="var(--chart-2)"
                        fillOpacity={0.6}
                      />

                    </AreaChart>
                  </ResponsiveContainer>}
                  {!hasPoints && (
                    <p className="text-sm text-muted-foreground" role="status">
                      {source ? "Este período está fora da Projeção de caixa." : "Aguardando dados da Projeção de caixa."}
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        );
      }} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {expenseCategories.length > 0 && (
          <Card
            className="card"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            <CardHeader>
              <CardTitle style={{ color: "var(--card-foreground)" }}>
                Despesas por Categoria
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={500}>
                <PieChart
                  tabIndex={-1}
                  onMouseDown={(_data, event) => {
                    event.preventDefault();
                  }}
                >
                  <Pie
                    data={expenseCategories}
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    dataKey="value"
                    isAnimationActive={false}
                    focusable={false}
                    label={(entry) => {
                      const name =
                        typeof entry.name === "string" ? entry.name : "";

                      const translatedName =
                        expenseCategoryLabels[name] ?? name;

                      return `${translatedName}: $${entry.value.toFixed(2)}`;
                    }}
                  >
                    {expenseCategories.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.color}
                        strokeWidth={0}
                      />
                    ))}
                  </Pie>

                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      color: "var(--card-foreground)",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        <Card
          style={{ background: "var(--card)", borderColor: "var(--border)" }}
        >
          <CardHeader>
            <CardTitle style={{ color: "var(--card-foreground)" }}>
              Alocação de Investimentos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={500}>
              <PieChart
                tabIndex={-1}
                onMouseDown={(_data, event) => {
                  event.preventDefault();
                }}
              >
                <Pie
                  data={investmentPortfolio}
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  dataKey="value"
                  isAnimationActive={false}
                  focusable={false}
                  label={(entry) => {
                    const name =
                      typeof entry.name === "string" ? entry.name : "";

                    const translatedName = investmentTypeLabels[name] ?? name;

                    return `${translatedName}: $${entry.value.toFixed(2)}`;
                  }}
                >
                  {investmentPortfolio.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.color}
                      strokeWidth={0}
                    />
                  ))}
                </Pie>

                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    color: "var(--card-foreground)",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Modal de meta de gastos */}
      <SpendingGoalModal
        open={showGoalModal}
        currentGoal={spendingGoal}
        onSave={handleSaveGoal}
        onCancel={() => setShowGoalModal(false)}
      />
    </div>
  );
}
