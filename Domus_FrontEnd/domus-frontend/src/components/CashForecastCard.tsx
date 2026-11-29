import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { buildCashForecast } from "../../../../shared/financial-intelligence/forecast";
import { type CapturedFinancialSnapshotV1 } from "../../../../shared/financial-intelligence";
import { type CashProjectionEntry } from "../../../../shared/financial-intelligence/cashflow";
import { financialAccountService } from "../service/financialAccountService";
import { Button } from "../ui-components/button";
import { Input } from "../ui-components/input";
import { Label } from "../ui-components/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../ui-components/card";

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
    [incomeDrop, setIncomeDrop] = useState("0"),
    [expenseRise, setExpenseRise] = useState("0");
  const [stress, setStress] = useState<ReturnType<
      typeof buildCashForecast
    > | null>(null),
    [stressError, setStressError] = useState("");
  useEffect(() => {
    let active = true;
    financialAccountService
      .snapshot()
      .then((value) => {
        if (active) setSnapshot(value);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);
  let forecast: ReturnType<typeof buildCashForecast> | null = null;
  try {
    if (snapshot) forecast = buildCashForecast(snapshot);
  } catch {
    /* Show unavailable state. */
  }
  const projected = forecast?.withIncome,
    without = forecast?.withoutIncome;
  const simulateStress = () => {
    try {
      if (!snapshot) return;
      const incomeReductionPercent = Number(incomeDrop),
        expenseIncreasePercent = Number(expenseRise);
      if (!incomeDrop.trim() || !expenseRise.trim())
        throw new Error("Informe os dois percentuais.");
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
        <CardTitle className="flex items-center gap-2">
          <span
            className="rounded-xl p-2"
            style={{
              background: "var(--financial-trust-light)",
              color: "var(--financial-trust)",
            }}
          >
            <CalendarDays size={19} />
          </span>
          Projeção de caixa
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {error || (snapshot && !forecast) ? (
          <p>
            Não foi possível montar a projeção. Confira seus lançamentos e tente
            novamente.
          </p>
        ) : !snapshot ? (
          <p>Carregando projeção...</p>
        ) : !projected || !without ? (
          <p>Cadastre uma conta com saldo para começar a projetar.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>
                De {date(snapshot.referenceDate)} até {date(forecast!.endDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>Estimativa parcial</span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border p-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Wallet size={16} />
                  Saldo registrado hoje
                </div>
                <p className="mt-2 text-xl font-bold">
                  {money(projected.initialBalance)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Valor já registrado nas contas
                </p>
              </div>
              <div className="rounded-xl border p-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <ArrowDownRight size={16} />
                  Após despesas
                </div>
                <p
                  className="mt-2 text-xl font-bold"
                  style={{ color: "var(--financial-danger)" }}
                >
                  {money(without.projectedBalance)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sem somar receitas futuras
                </p>
              </div>
              <div className="rounded-xl border p-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <ArrowUpRight size={16} />
                  Com receitas previstas
                </div>
                <p
                  className="mt-2 text-xl font-bold"
                  style={{ color: "var(--financial-income)" }}
                >
                  {money(projected.projectedBalance)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Acumulado estimado até {date(forecast!.endDate)}
                </p>
              </div>
            </div>
            <div
              className="rounded-xl p-3 text-sm"
              style={{ background: "var(--financial-trust-light)" }}
            >
              <strong>
                Menor saldo estimado com receitas:{" "}
                {money(projected.minimumBalance)}
              </strong>{" "}
              em {date(projected.minimumDate)}. Entradas e saídas no mesmo dia
              são simuladas com as saídas primeiro.
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">Próximos lançamentos</h3>
                <span className="text-xs text-muted-foreground">
                  {projected.entries.length} no período
                </span>
              </div>
              {projected.entries.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Nenhum lançamento com data incluído na estimativa.
                </p>
              ) : (
                <>
                  <div
                    className="mt-2 divide-y"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {projected.entries.slice(0, 5).map((entry) => (
                      <div
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                        key={entry.id}
                      >
                        <div>
                          <p className="font-medium">
                            {entryName(snapshot, entry)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {date(entry.date)} ·{" "}
                            {entry.kind === "income_expected"
                              ? "Receita prevista"
                              : entry.kind === "statement_due"
                                ? "Fatura"
                                : "Despesa prevista"}
                          </p>
                        </div>
                        <strong
                          style={{
                            color:
                              entry.kind === "income_expected"
                                ? "var(--financial-income)"
                                : "var(--financial-danger)",
                          }}
                        >
                          {entry.kind === "income_expected" ? "+" : "−"}{" "}
                          {money(entry.remaining)}
                        </strong>
                      </div>
                    ))}
                  </div>
                  {projected.entries.length > 5 && (
                    <details className="mt-2 text-sm">
                      <summary
                        className="cursor-pointer font-medium"
                        style={{ color: "var(--financial-trust)" }}
                      >
                        Ver mais {projected.entries.length - 5} lançamentos
                      </summary>
                      <div className="mt-2 space-y-2">
                        {projected.entries.slice(5).map((entry) => (
                          <p key={entry.id}>
                            {date(entry.date)} · {entryName(snapshot, entry)} ·{" "}
                            {entry.kind === "income_expected" ? "+" : "−"}{" "}
                            {money(entry.remaining)}
                          </p>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              )}
            </div>
            <details className="rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer font-semibold">
                Ver saldos por conta
              </summary>
              <p className="mt-2 text-xs text-muted-foreground">
                A estimativa por conta inclui somente lançamentos com conta
                definida.
              </p>
              {projected.byAccount.map((account) => (
                <p className="mt-1" key={account.accountId}>
                  {accountName(snapshot, account.accountId)}:{" "}
                  {money(account.initialBalance)} hoje ·{" "}
                  {money(account.projectedBalance)} estimados
                </p>
              ))}
            </details>
            <details className="rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer font-semibold">
                Testar cenário de estresse
              </summary>
              <p className="mt-2 text-xs text-muted-foreground">
                Hipótese aplicada apenas aos valores futuros pendentes: reduza
                receitas e/ou aumente todas as saídas previstas.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="stress-income">
                    Redução das receitas (%)
                  </Label>
                  <Input
                    id="stress-income"
                    type="number"
                    min="0"
                    max="100"
                    value={incomeDrop}
                    onChange={(e) => {
                      setIncomeDrop(e.target.value);
                      setStress(null);
                    }}
                  />
                </div>
                <div>
                  <Label htmlFor="stress-expense">Aumento das saídas (%)</Label>
                  <Input
                    id="stress-expense"
                    type="number"
                    min="0"
                    max="100"
                    value={expenseRise}
                    onChange={(e) => {
                      setExpenseRise(e.target.value);
                      setStress(null);
                    }}
                  />
                </div>
                <Button
                  type="button"
                  className="self-end"
                  onClick={simulateStress}
                >
                  Calcular cenário
                </Button>
              </div>
              {stressError && (
                <p role="alert" className="mt-2">
                  {stressError}
                </p>
              )}
              {stress?.withIncome && (
                <p className="mt-3">
                  Saldo estimado:{" "}
                  <strong>{money(stress.withIncome.projectedBalance)}</strong> ·
                  menor saldo:{" "}
                  <strong>{money(stress.withIncome.minimumBalance)}</strong>
                </p>
              )}
            </details>
            <details
              className="rounded-xl border p-3 text-sm"
              style={{ borderColor: "var(--financial-trust)" }}
            >
              <summary className="flex cursor-pointer items-center gap-2 font-semibold">
                <ShieldAlert size={16} /> Projeção parcial · confira as
                informações
              </summary>
              <p className="mt-2 text-muted-foreground">
                {projected.warnings.join(" ")}
              </p>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
