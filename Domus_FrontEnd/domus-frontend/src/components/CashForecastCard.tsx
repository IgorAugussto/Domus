import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { buildCashForecast, summarizeCashForecast, type CashForecastChartSource } from "../../../../shared/financial-intelligence/forecast";
import { parseCentavos, type Centavos, type CapturedFinancialSnapshotV1 } from "../../../../shared/financial-intelligence";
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
    if (snapshot) forecast = buildCashForecast(snapshot, undefined, budget);
  } catch {
    /* Show unavailable state. */
  }
  const projected = forecast?.withIncome,
    without = forecast?.withoutIncome;
  const months=projected && snapshot && forecast ? summarizeCashForecast(projected,snapshot.referenceDate,forecast.endDate) : [];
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
            <p className="text-sm text-muted-foreground">Saldo atual + recebimentos pendentes − pagamentos pendentes. Valores já movimentados não são somados novamente.</p>
            <div className="grid gap-3 md:grid-cols-3">
              {[{label:"Saldo atual nas contas",value:projected.initialBalance,help:"Dinheiro registrado hoje",tone:"trust",icon:Wallet},{label:"Saldo previsto no fim deste mês",value:months[0]?.closing??projected.initialBalance,help:`Até o fim de ${months[0]?.month.split("-").reverse().join("/")} · com receitas previstas`,tone:"income",icon:ArrowUpRight},{label:"Menor saldo previsto",value:projected.minimumBalance,help:`Em ${date(projected.minimumDate)} · dentro do período`,tone:"investment",icon:ArrowDownRight}].map(({label,value,help,tone,icon:Icon})=><div key={label} className="rounded-xl border border-t-[3px] p-4 shadow-sm" style={{borderTopColor:`var(--financial-${value<0?"danger":tone})`,background:`linear-gradient(135deg, color-mix(in srgb, var(--financial-${value<0?"danger":tone}) 9%, var(--card)), var(--card))`}}><div className="flex items-center gap-2 text-sm text-muted-foreground"><span className="rounded-lg p-2" style={{color:`var(--financial-${value<0?"danger":tone})`,background:`color-mix(in srgb, var(--financial-${value<0?"danger":tone}) 14%, transparent)`}}><Icon size={17}/></span>{label}</div><p className="mt-2 text-xl font-bold" style={{color:`var(--financial-${value<0?"danger":tone})`}}>{money(value)}</p><p className="mt-1 text-xs text-muted-foreground">{help}</p></div>)}
            </div>
            <div className="rounded-xl border-l-4 p-4 text-sm space-y-2" style={{borderLeftColor:"var(--financial-investment)",background:"color-mix(in srgb, var(--financial-investment) 7%, var(--card))"}}>
              <p><strong>Gastos cotidianos futuros podem estar faltando.</strong> O cálculo usa somente o que está cadastrado e o orçamento adicional informado abaixo. O saldo previsto não é dinheiro livre para gastar.</p>
              <p>Parcelas, faturas, recorrências e despesas avulsas cadastradas estão em “Saídas cadastradas”. Novas compras de mercado, combustível e outros gastos não são repetidas automaticamente. Aportes e resgates de investimentos não entram na estimativa. Pendências vencidas ou sem data podem ficar de fora; confira os avisos abaixo.</p>
              <p>No mesmo dia, simulamos as saídas antes das receitas; o menor saldo pode ocorrer antes de um recebimento do próprio dia.</p>
            </div>
            <details className="rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer font-semibold">Estimar gastos adicionais ainda não cadastrados</summary>
              <p className="mt-2 text-muted-foreground">Informe apenas o que ainda não aparece nas saídas cadastradas, para evitar duplicidade. Orçamento temporário desta tela. Por prudência, o restante deste mês sai hoje e o valor dos próximos meses sai no primeiro dia de cada mês.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2"><label>Restante deste mês (R$)<Input inputMode="decimal" value={currentBudget} onChange={e=>setCurrentBudget(e.target.value)} placeholder="0,00"/></label><label>Cada mês seguinte (R$)<Input inputMode="decimal" value={monthlyBudget} onChange={e=>setMonthlyBudget(e.target.value)} placeholder="0,00"/></label></div>
              <Button type="button" className="mt-3" onClick={applyBudget}>Aplicar orçamento à projeção</Button>{budget && <Button type="button" variant="outline" onClick={()=>{setBudget(undefined);setCurrentBudget("");setMonthlyBudget("");setBudgetError("");setStress(null);}}>Remover orçamento</Button>}{budgetError&&<p role="alert">{budgetError}</p>}
            </details>
            <div><h3 className="font-semibold" style={{color:"var(--financial-trust)"}}>Evolução mês a mês</h3><p className="text-xs text-muted-foreground">O mês atual considera apenas o período a partir de hoje. Entradas são previstas, não garantidas.</p><div className="overflow-x-auto"><table className="mt-3 w-full text-sm text-right"><thead style={{background:"var(--financial-trust-light)",color:"var(--financial-trust)"}}><tr><th className="p-2 text-left">Mês</th><th className="p-2">Saldo inicial</th><th className="p-2">Entradas previstas</th><th className="p-2">Saídas cadastradas</th><th className="p-2">Gastos adicionais</th><th className="p-2">Saldo final previsto</th></tr></thead><tbody>{months.map(row=><tr key={row.month} className="border-t"><th className="p-2 text-left font-normal">{row.month.split("-").reverse().join("/")}</th><td className="p-2">{money(row.opening)}</td><td className="p-2 font-medium" style={{color:"var(--financial-income)"}}>{money(row.income)}</td><td className="p-2" style={{color:"var(--financial-danger)"}}>{money(row.commitments)}</td><td className="p-2" style={{color:"var(--financial-investment)"}}>{budget?money(row.budget):"Não estimados"}</td><td className="p-2 font-semibold" style={{color:row.closing<0?"var(--financial-danger)":"var(--financial-income)",background:row.closing<0?"var(--financial-danger-light)":"var(--financial-income-light)"}}>{money(row.closing)}</td></tr>)}</tbody></table></div></div>
            <p className="text-sm">Saldo previsto em {date(forecast!.endDate)}: <strong>{money(projected.projectedBalance)}</strong>. Depende de receber as receitas e de cadastrar ou estimar todos os gastos.</p>
            <details className="rounded-xl border p-3 text-sm"><summary className="cursor-pointer font-semibold">Cenário sem novos recebimentos</summary><p className="mt-2">Se nenhuma receita futura entrar, o saldo ao fim do período seria {money(without.projectedBalance)}, pagando as saídas previstas{budget?" e o orçamento adicional":""}. É uma hipótese de segurança, não a previsão principal.</p></details>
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
  return <>{card}{renderChart(chartSource)}</>;
}
