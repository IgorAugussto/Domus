import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  parseCentavos,
  type CapturedFinancialSnapshotV1,
} from "../../../../shared/financial-intelligence";
import {
  summarizeAllocations,
  reserveProgress,
  type PolicySnapshot,
  type FinancialGoal,
} from "../../../../shared/financial-intelligence/policy";
import {
  monthlyCashDiagnostics,
  protectedFundsImpact,
} from "../../../../shared/financial-intelligence/diagnostics";
import { simulatePurchase } from "../../../../shared/financial-intelligence/simulator";
import {
  financialAccountService,
  normalizeMoney,
} from "../service/financialAccountService";
import { financialPolicyService } from "../service/financialPolicyService";
import { Button } from "../ui-components/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../ui-components/card";
import { Input } from "../ui-components/input";
import { Label } from "../ui-components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui-components/select";

const currency = (v: number) =>
  (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const errorText = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  "message" in e &&
  typeof e.message === "string"
    ? e.message
    : "Confira os dados e tente novamente.";
function Choice({
  value,
  onChange,
  options,
  placeholder = "Escolha",
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
const field = (
  label: string,
  id: string,
  value: string,
  set: (v: string) => void,
  type = "text",
) => (
  <div className="space-y-1">
    <Label htmlFor={id}>{label}</Label>
    <Input
      id={id}
      type={type}
      value={value}
      onChange={(e) => set(e.target.value)}
    />
  </div>
);

export function IntelligencePage() {
  const [snapshot, setSnapshot] = useState<CapturedFinancialSnapshotV1 | null>(
    null,
  );
  const [plan, setPlan] = useState<PolicySnapshot | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [marginKind, setMarginKind] = useState("none"),
    [margin, setMargin] = useState(""),
    [contribution, setContribution] = useState(""),
    [essential, setEssential] = useState(""),
    [reserveMonths, setReserveMonths] = useState(""),
    [reserveUse, setReserveUse] = useState("protected");
  const [goalId, setGoalId] = useState<string | null>(null),
    [goalName, setGoalName] = useState(""),
    [goalAmount, setGoalAmount] = useState(""),
    [goalDate, setGoalDate] = useState(""),
    [goalPriority, setGoalPriority] = useState("flexible");
  const [allocationAccount, setAllocationAccount] = useState(""),
    [allocationKind, setAllocationKind] = useState("reserve"),
    [allocationGoal, setAllocationGoal] = useState(""),
    [allocationAmount, setAllocationAmount] = useState("");
  const [method, setMethod] = useState("cash"),
    [purchaseAmount, setPurchaseAmount] = useState(""),
    [entry, setEntry] = useState("0"),
    [purchaseDate, setPurchaseDate] = useState(""),
    [count, setCount] = useState("1"),
    [purchaseAccount, setPurchaseAccount] = useState(""),
    [card, setCard] = useState(""),
    [cardLimit, setCardLimit] = useState("");
  const [result, setResult] = useState<ReturnType<
      typeof simulatePurchase
    > | null>(null),
    [previousResult, setPreviousResult] = useState<ReturnType<
      typeof simulatePurchase
    > | null>(null);
  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      financialAccountService.snapshot(),
      financialPolicyService.load(),
    ]);
    setSnapshot(s);
    setPlan(p);
    return { s, p };
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([
      financialAccountService.snapshot(),
      financialPolicyService.load(),
    ])
      .then(([s, p]) => {
        if (!active) return;
        setSnapshot(s);
        setPlan(p);
        setPurchaseDate(s.referenceDate);
        setMarginKind(p.policy?.marginKind ?? "none");
        setMargin(p.policy?.marginValue ?? "");
        setContribution(p.policy?.monthlyContribution ?? "");
        setEssential(p.policy?.essentialMonthlyExpenses ?? "");
        setReserveMonths(p.policy?.reserveTargetMonths?.toString() ?? "");
        setReserveUse(p.policy?.reserveInUse ? "use" : "protected");
      })
      .catch((e) => {
        if (active) setMessage(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
      await load();
      setResult(null);
      setPreviousResult(null);
      setMessage(success);
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const savePolicy = (e: FormEvent) => {
    e.preventDefault();
    const m = marginKind === "none" ? null : normalizeMoney(margin),
      c = contribution.trim() ? normalizeMoney(contribution) : null,
      essentialValue = essential.trim() ? normalizeMoney(essential) : null,
      n = reserveMonths.trim() ? Number(reserveMonths) : null;
    if (
      (marginKind !== "none" && m === null) ||
      (contribution.trim() && c === null) ||
      (essential.trim() && essentialValue === null) ||
      (n !== null && (!Number.isInteger(n) || n < 1 || n > 120))
    ) {
      setMessage("Confira os valores da margem, aporte e reserva.");
      return;
    }
    void run(
      () =>
        financialPolicyService.savePolicy({
          marginKind:
            marginKind === "none" ? null : (marginKind as "amount" | "percent"),
          marginValue: m,
          monthlyContribution: c,
          essentialMonthlyExpenses: essentialValue,
          reserveTargetMonths: n,
          reserveInUse: reserveUse === "use",
        }),
      "Preferências salvas.",
    );
  };
  const resetGoal = () => {
    setGoalId(null);
    setGoalName("");
    setGoalAmount("");
    setGoalDate("");
    setGoalPriority("flexible");
  };
  const editGoal = (g: FinancialGoal) => {
    setGoalId(g.id);
    setGoalName(g.name);
    setGoalAmount(g.targetAmount);
    setGoalDate(g.targetDate ?? "");
    setGoalPriority(g.priority);
  };
  const saveGoal = (e: FormEvent) => {
    e.preventDefault();
    const amount = normalizeMoney(goalAmount);
    if (!amount || !goalName.trim()) {
      setMessage("Informe nome e valor da meta.");
      return;
    }
    void run(async () => {
      await financialPolicyService.saveGoal({
        id: goalId,
        name: goalName,
        amount,
        date: goalDate || null,
        priority: goalPriority as "required" | "flexible",
        archived: false,
      });
      resetGoal();
    }, "Meta salva.");
  };
  const allocate = (e: FormEvent) => {
    e.preventDefault();
    const amount = normalizeMoney(allocationAmount);
    if (
      !allocationAccount ||
      amount === null ||
      (allocationKind === "goal" && !allocationGoal)
    ) {
      setMessage("Informe a conta, o destino e o valor a separar.");
      return;
    }
    void run(
      () =>
        financialPolicyService.setAllocation({
          accountId: allocationAccount,
          kind: allocationKind as "reserve" | "goal",
          goalId: allocationKind === "goal" ? allocationGoal : null,
          amount,
        }),
      "Valor separado atualizado.",
    );
  };
  const simulate = (e: FormEvent) => {
    e.preventDefault();
    try {
      if (!snapshot) throw new Error("Dados indisponíveis.");
      const total = parseCentavos(purchaseAmount.replace(",", ".")),
        down = parseCentavos(
          (method === "cash" ? "0" : entry).replace(",", "."),
        );
      const limit = cardLimit.trim()
        ? parseCentavos(cardLimit.replace(",", "."))
        : null;
      if (
        total === null ||
        down === null ||
        (cardLimit.trim() && limit === null)
      )
        throw new Error("Informe valores válidos.");
      setResult(
        simulatePurchase(snapshot, {
          method: method as "cash" | "card",
          amount: total,
          entry: down,
          date: purchaseDate,
          installments: method === "cash" ? 1 : Number(count),
          accountId: purchaseAccount,
          cardId: method === "card" ? card : undefined,
          availableLimit: method === "card" ? limit : null,
        }),
      );
      setMessage("");
    } catch (error) {
      setResult(null);
      setMessage(errorText(error));
    }
  };
  if (loading) return <p>Carregando planejamento...</p>;
  if (!snapshot || !plan)
    return (
      <div>
        <h2 className="text-xl font-bold">Planejamento</h2>
        <p role="status">Não foi possível carregar os dados. {message}</p>
      </div>
    );
  const reserve = reserveProgress(plan);
  const impact = result
    ? protectedFundsImpact(snapshot, result.scenario, plan)
    : null;
  const diagnostics = result
    ? monthlyCashDiagnostics(
        snapshot,
        result.scenario,
        plan.policy,
        result.endDate,
      )
    : null;
  const accounts =
    snapshot.accounts.status === "unavailable" ? [] : snapshot.accounts.items;
  const summary = summarizeAllocations(accounts, plan);
  const activeGoals = plan.goals.filter((g) => !g.archived);
  const cards = snapshot.sources.cards
    .filter((c) => c.active === true)
    .map((c) => ({
      value: String(c.id),
      label: `${c.nickname || c.brand} •••• ${c.lastFourDigits}`,
    }));
  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-xl font-bold"
          style={{ color: "var(--financial-trust)" }}
        >
          Planejamento
        </h2>
        <p className="text-sm text-muted-foreground">
          Organize sua margem, metas e reserva; simule compras sem registrar
          despesas.
        </p>
      </div>
      {message && <p role="status">{message}</p>}
      <Card>
        <CardHeader>
          <CardTitle>Margem e reserva</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={savePolicy} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Margem mínima</Label>
              <Choice
                value={marginKind}
                onChange={setMarginKind}
                options={[
                  { value: "none", label: "Ainda não definida" },
                  { value: "amount", label: "Valor em reais" },
                  { value: "percent", label: "Porcentagem da receita" },
                ]}
              />
            </div>
            {marginKind !== "none" &&
              field(
                marginKind === "percent" ? "Margem (%)" : "Margem (R$)",
                "margin",
                margin,
                setMargin,
              )}
            {field(
              "Aporte mensal desejado (R$), opcional",
              "contribution",
              contribution,
              setContribution,
            )}
            {field(
              "Despesas essenciais por mês (R$), opcional",
              "essential",
              essential,
              setEssential,
            )}
            {field(
              "Reserva desejada em meses, opcional",
              "reserveMonths",
              reserveMonths,
              setReserveMonths,
              "number",
            )}
            <div className="space-y-1">
              <Label>Uso da reserva de emergência</Label>
              <Choice
                value={reserveUse}
                onChange={setReserveUse}
                options={[
                  { value: "protected", label: "Manter protegida" },
                  { value: "use", label: "Estou utilizando a reserva" },
                ]}
              />
            </div>
            <p className="text-sm text-muted-foreground md:col-span-2">
              A reserva é protegida até você informar que vai usá-la. A meta em
              meses usa o valor de despesas essenciais informado por você. A
              reserva contabiliza valores separados nas contas; investimentos
              ainda não estão integrados.
            </p>
            <Button disabled={busy}>Salvar preferências</Button>
          </form>
          {reserve && (
            <div className="mt-4 rounded-xl border p-3 text-sm">
              <p>
                Reserva separada: <strong>{currency(reserve.reserved)}</strong>
                {reserve.target !== null
                  ? ` · meta ${currency(reserve.target)} · faltam ${currency(reserve.deficit!)}`
                  : " · informe os custos essenciais e os meses desejados para calcular a meta."}
              </p>
              <p className="text-muted-foreground">
                {reserve.coverage === null
                  ? "Cobertura em meses indisponível."
                  : `Cobertura estimada: ${reserve.coverage.toFixed(1)} meses de despesas essenciais.`}{" "}
                Valores conforme as preferências salvas.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Metas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={saveGoal} className="grid gap-4 md:grid-cols-2">
            {field("Nome da meta", "goalName", goalName, setGoalName)}
            {field(
              "Valor da meta (R$)",
              "goalAmount",
              goalAmount,
              setGoalAmount,
            )}
            {field(
              "Prazo (opcional)",
              "goalDate",
              goalDate,
              setGoalDate,
              "date",
            )}
            <div className="space-y-1">
              <Label>Prioridade</Label>
              <Choice
                value={goalPriority}
                onChange={setGoalPriority}
                options={[
                  { value: "flexible", label: "Flexível" },
                  { value: "required", label: "Obrigatória" },
                ]}
              />
            </div>
            <div className="flex gap-2">
              <Button disabled={busy}>
                {goalId ? "Salvar alterações" : "Criar meta"}
              </Button>
              {goalId && (
                <Button type="button" variant="outline" onClick={resetGoal}>
                  Cancelar edição
                </Button>
              )}
            </div>
          </form>
          {activeGoals.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma meta cadastrada. Separar dinheiro é opcional.
            </p>
          ) : (
            activeGoals.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
              >
                <div>
                  <p className="font-semibold">
                    {g.name} · {currency(parseCentavos(g.targetAmount)!)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Separado:{" "}
                    {currency(
                      plan.allocations
                        .filter((a) => a.goalId === g.id)
                        .reduce((sum, a) => sum + parseCentavos(a.amount)!, 0),
                    )}{" "}
                    · {g.priority === "required" ? "Obrigatória" : "Flexível"}
                    {g.targetDate
                      ? ` · prazo ${g.targetDate.split("-").reverse().join("/")}`
                      : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => editGoal(g)}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          financialPolicyService.saveGoal({
                            id: g.id,
                            name: g.name,
                            amount: g.targetAmount,
                            date: g.targetDate,
                            priority: g.priority,
                            archived: true,
                          }),
                        "Meta arquivada.",
                      )
                    }
                  >
                    Arquivar
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Dinheiro separado</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Separe valores existentes em uma conta para a reserva ou uma meta.
            Use zero para liberar um valor separado.
          </p>
          {summary.rows.map((a) => (
            <p key={a.accountId}>
              {a.name} · {a.holder}: saldo {currency(a.balance)} · separado{" "}
              {currency(a.allocated)} · livre {currency(a.free)}
              {plan.policy?.reserveInUse
                ? ` · disponível usando reserva ${currency(a.available)}`
                : ""}
            </p>
          ))}
          {summary.warnings.map((w) => (
            <p key={w} role="status">
              {w}
            </p>
          ))}
          <form onSubmit={allocate} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Conta</Label>
              <Choice
                value={allocationAccount}
                onChange={setAllocationAccount}
                options={accounts.map((a) => ({
                  value: a.id,
                  label: `${a.name} · ${a.holder}`,
                }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Destino</Label>
              <Choice
                value={allocationKind}
                onChange={setAllocationKind}
                options={[
                  { value: "reserve", label: "Reserva de emergência" },
                  { value: "goal", label: "Meta" },
                ]}
              />
            </div>
            {allocationKind === "goal" && (
              <div className="space-y-1">
                <Label>Meta</Label>
                <Choice
                  value={allocationGoal}
                  onChange={setAllocationGoal}
                  options={activeGoals.map((g) => ({
                    value: g.id,
                    label: g.name,
                  }))}
                />
              </div>
            )}
            {field(
              "Valor a manter separado (R$)",
              "allocationAmount",
              allocationAmount,
              setAllocationAmount,
            )}
            <Button disabled={busy}>Atualizar valor separado</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Simular compra</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Informe as condições reais. A simulação não cadastra nem paga a
            compra.
          </p>
          <form onSubmit={simulate} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Forma de pagamento</Label>
              <Choice
                value={method}
                onChange={(v) => {
                  setMethod(v);
                  setResult(null);
                }}
                options={[
                  { value: "cash", label: "À vista pela conta" },
                  { value: "card", label: "Cartão de crédito" },
                ]}
              />
            </div>
            {field(
              "Valor total da oferta (R$)",
              "purchaseAmount",
              purchaseAmount,
              (v) => {
                setPurchaseAmount(v);
                setResult(null);
              },
            )}
            {field(
              "Data da compra",
              "purchaseDate",
              purchaseDate,
              (v) => {
                setPurchaseDate(v);
                setResult(null);
              },
              "date",
            )}
            <div className="space-y-1">
              <Label>Conta para pagamento</Label>
              <Choice
                value={purchaseAccount}
                onChange={(v) => {
                  setPurchaseAccount(v);
                  setResult(null);
                }}
                options={accounts.map((a) => ({
                  value: a.id,
                  label: `${a.name} · ${a.holder}`,
                }))}
              />
            </div>
            {method === "card" && (
              <>
                <div className="space-y-1">
                  <Label>Cartão</Label>
                  <Choice
                    value={card}
                    onChange={(v) => {
                      setCard(v);
                      setResult(null);
                    }}
                    options={cards}
                  />
                </div>
                {field(
                  "Quantidade de parcelas",
                  "count",
                  count,
                  (v) => {
                    setCount(v);
                    setResult(null);
                  },
                  "number",
                )}
                {field("Entrada pela conta (R$)", "entry", entry, (v) => {
                  setEntry(v);
                  setResult(null);
                })}
                {field(
                  "Limite disponível (R$), opcional",
                  "cardLimit",
                  cardLimit,
                  (v) => {
                    setCardLimit(v);
                    setResult(null);
                  },
                )}
              </>
            )}
            <Button>Simular</Button>
          </form>
          {previousResult && (
            <div className="space-y-1 rounded-xl border p-3">
              <p className="font-semibold">Cenário guardado para comparação</p>
              <p>
                Total {currency(previousResult.total)} · saldo estimado{" "}
                {currency(previousResult.scenario.projectedBalance)} · menor
                saldo {currency(previousResult.scenario.minimumBalance)}
              </p>
              <p className="text-xs text-muted-foreground">
                Até {previousResult.endDate.split("-").reverse().join("/")} ·{" "}
                {previousResult.installments.length
                  ? `${previousResult.installments.length} parcelas`
                  : "à vista"}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreviousResult(null)}
              >
                Limpar comparação
              </Button>
            </div>
          )}
          {result && (
            <div className="space-y-2 rounded-xl border p-4" role="status">
              <p className="font-semibold">
                Comparação até {result.endDate.split("-").reverse().join("/")}
              </p>
              <p>
                Sem a compra: saldo estimado{" "}
                {currency(result.baseline.projectedBalance)} · menor saldo{" "}
                {currency(result.baseline.minimumBalance)}
              </p>
              <p>
                Com a compra: saldo estimado{" "}
                {currency(result.scenario.projectedBalance)} · menor saldo{" "}
                {currency(result.scenario.minimumBalance)}
              </p>
              <p>
                Valor total: {currency(result.total)}
                {result.entry > 0 ? ` · entrada ${currency(result.entry)}` : ""}
                {result.installments.length
                  ? ` · ${result.installments.length} parcelas, primeira ${currency(result.installments[0].value)} em ${result.installments[0].due.split("-").reverse().join("/")}`
                  : ""}
              </p>
              {result.limitInsufficient !== null && (
                <p>
                  {result.limitInsufficient
                    ? "O valor financiado supera o limite informado."
                    : "O limite informado cobre o valor financiado; confirme as condições com o banco."}
                </p>
              )}
              {impact && (
                <p>
                  Valores protegidos: {currency(impact.protectedTotal)} · menor
                  saldo após proteção: {currency(impact.minimumAfterProtected)}
                  {impact.minimumAfterProtected < 0
                    ? " · atenção: os valores protegidos podem ser afetados"
                    : ""}
                </p>
              )}
              {impact?.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
              {diagnostics && (
                <div>
                  <p className="font-semibold">Fluxo mensal estimado</p>
                  {diagnostics.rows.map((row) => (
                    <p className="text-sm" key={row.month}>
                      {row.month}: entradas {currency(row.income)} · saídas{" "}
                      {currency(row.expense)} · sobra {currency(row.remainder)}
                      {row.afterPolicy === null
                        ? " · defina margem e aporte para comparar"
                        : ` · após margem e aporte ${currency(row.afterPolicy)}`}
                    </p>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    {diagnostics.reason}
                  </p>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {result.warnings.join(" ")}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreviousResult(result)}
              >
                Guardar cenário para comparar
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
