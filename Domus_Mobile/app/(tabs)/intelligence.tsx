import { useCallback, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  parseCentavos,
  type CapturedFinancialSnapshotV1,
} from "../../../shared/financial-intelligence";
import {
  summarizeAllocations,
  reserveProgress,
  type PolicySnapshot,
  type FinancialGoal,
} from "../../../shared/financial-intelligence/policy";
import {
  monthlyCashDiagnostics,
  protectedFundsImpact,
} from "../../../shared/financial-intelligence/diagnostics";
import { simulatePurchase } from "../../../shared/financial-intelligence/simulator";
import {
  financialAccountService,
  normalizeMoney,
} from "../../services/financialAccountService";
import { financialPolicyService } from "../../services/financialPolicyService";
import { Button } from "../../components/ui/Button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Label } from "../../components/ui/Label";
import { Select } from "../../components/ui/Select";
import { ScreenHeader } from "../../components/ui/ScreenHeader";

const money = (v: number) =>
  (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const errorText = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  "message" in e &&
  typeof e.message === "string"
    ? e.message
    : "Confira os dados e tente novamente.";
function Field({
  label,
  value,
  onChange,
  keyboard = "default",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: "default" | "decimal-pad" | "numeric";
  placeholder?: string;
}) {
  return (
    <View>
      <Label>{label}</Label>
      <Input
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        placeholder={placeholder}
      />
    </View>
  );
}
export default function IntelligenceScreen() {
  const [snapshot, setSnapshot] = useState<CapturedFinancialSnapshotV1 | null>(
      null,
    ),
    [plan, setPlan] = useState<PolicySnapshot | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [message, setMessage] = useState("");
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
  useFocusEffect(
    useCallback(() => {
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
    }, []),
  );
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
  const savePolicy = () => {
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
      setMessage("Confira margem, aporte e reserva.");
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
  const saveGoal = () => {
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
  const allocate = () => {
    const amount = normalizeMoney(allocationAmount);
    if (
      !allocationAccount ||
      amount === null ||
      (allocationKind === "goal" && !allocationGoal)
    ) {
      setMessage("Informe a conta, o destino e o valor.");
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
  const simulate = () => {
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
  const text = "text-cardForeground dark:text-cardForegroundDark",
    muted = "text-sm text-mutedForeground dark:text-mutedForegroundDark";
  if (loading)
    return (
      <View className="flex-1 bg-white p-4 dark:bg-slate-900">
        <Text className={text}>Carregando planejamento...</Text>
      </View>
    );
  if (!snapshot || !plan)
    return (
      <View className="flex-1 bg-white p-4 dark:bg-slate-900">
        <Text className={text}>
          Não foi possível carregar o planejamento. {message}
        </Text>
      </View>
    );
  const reserve = reserveProgress(plan);
  const impact = result
      ? protectedFundsImpact(snapshot, result.scenario, plan)
      : null,
    diagnostics = result
      ? monthlyCashDiagnostics(
          snapshot,
          result.scenario,
          plan.policy,
          result.endDate,
        )
      : null;
  const accounts =
      snapshot.accounts.status === "unavailable" ? [] : snapshot.accounts.items,
    summary = summarizeAllocations(accounts, plan),
    goals = plan.goals.filter((g) => !g.archived),
    cards = snapshot.sources.cards
      .filter((c) => c.active === true)
      .map((c) => ({
        value: String(c.id),
        label: `${c.nickname || c.brand} •••• ${c.lastFourDigits}`,
      })),
    accountOptions = accounts.map((a) => ({
      value: a.id,
      label: `${a.name} · ${a.holder}`,
    }));
  return (
    <ScrollView
      className="flex-1 bg-white dark:bg-slate-900"
      contentContainerClassName="gap-4 p-4 pb-28"
      keyboardShouldPersistTaps="handled"
    >
      <ScreenHeader
        title="Planejamento"
        subtitle="Metas, reserva e simulação"
        icon="analytics"
      />
      {!!message && (
        <Text accessibilityLiveRegion="polite" className={text}>
          {message}
        </Text>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Margem e reserva</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <View>
            <Label>Margem mínima</Label>
            <Select
              value={marginKind}
              onValueChange={setMarginKind}
              options={[
                { value: "none", label: "Ainda não definida" },
                { value: "amount", label: "Valor em reais" },
                { value: "percent", label: "Porcentagem da receita" },
              ]}
            />
          </View>
          {marginKind !== "none" && (
            <Field
              label={marginKind === "percent" ? "Margem (%)" : "Margem (R$)"}
              value={margin}
              onChange={setMargin}
              keyboard="decimal-pad"
            />
          )}
          <Field
            label="Aporte mensal desejado (R$), opcional"
            value={contribution}
            onChange={setContribution}
            keyboard="decimal-pad"
          />
          <Field
            label="Despesas essenciais por mês (R$), opcional"
            value={essential}
            onChange={setEssential}
            keyboard="decimal-pad"
          />
          <Field
            label="Reserva desejada em meses, opcional"
            value={reserveMonths}
            onChange={setReserveMonths}
            keyboard="numeric"
          />
          <View>
            <Label>Uso da reserva</Label>
            <Select
              value={reserveUse}
              onValueChange={setReserveUse}
              options={[
                { value: "protected", label: "Manter protegida" },
                { value: "use", label: "Estou utilizando a reserva" },
              ]}
            />
          </View>
          <Text className={muted}>
            A reserva fica protegida até você informar que vai usá-la. A meta em
            meses usa o valor de despesas essenciais informado por você. A
            reserva contabiliza valores separados nas contas; investimentos
            ainda não estão integrados.
          </Text>
          <Button disabled={busy} onPress={savePolicy}>
            Salvar preferências
          </Button>
          {reserve && (
            <View className="rounded-xl border border-border p-3 dark:border-borderDark">
              <Text className={text}>
                Reserva separada: {money(reserve.reserved)}
                {reserve.target !== null
                  ? ` · meta ${money(reserve.target)} · faltam ${money(reserve.deficit!)}`
                  : " · informe os custos essenciais e os meses desejados para calcular a meta."}
              </Text>
              <Text className={muted}>
                {reserve.coverage === null
                  ? "Cobertura em meses indisponível."
                  : `Cobertura estimada: ${reserve.coverage.toFixed(1)} meses de despesas essenciais.`}{" "}
                Valores conforme as preferências salvas.
              </Text>
            </View>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Metas</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <Field label="Nome da meta" value={goalName} onChange={setGoalName} />
          <Field
            label="Valor da meta (R$)"
            value={goalAmount}
            onChange={setGoalAmount}
            keyboard="decimal-pad"
          />
          <Field
            label="Prazo opcional (AAAA-MM-DD)"
            value={goalDate}
            onChange={setGoalDate}
            placeholder="2028-12-31"
          />
          <View>
            <Label>Prioridade</Label>
            <Select
              value={goalPriority}
              onValueChange={setGoalPriority}
              options={[
                { value: "flexible", label: "Flexível" },
                { value: "required", label: "Obrigatória" },
              ]}
            />
          </View>
          <Button disabled={busy} onPress={saveGoal}>
            {goalId ? "Salvar alterações" : "Criar meta"}
          </Button>
          {!!goalId && (
            <Button variant="outline" onPress={resetGoal}>
              Cancelar edição
            </Button>
          )}
          {goals.length === 0 ? (
            <Text className={muted}>
              Nenhuma meta cadastrada. Separar dinheiro é opcional.
            </Text>
          ) : (
            goals.map((g) => (
              <View
                key={g.id}
                className="gap-2 rounded-xl border border-border p-3 dark:border-borderDark"
              >
                <Text className={`${text} font-semibold`}>
                  {g.name} · {money(parseCentavos(g.targetAmount)!)}
                </Text>
                <Text className={muted}>
                  Separado:{" "}
                  {money(
                    plan.allocations
                      .filter((a) => a.goalId === g.id)
                      .reduce((sum, a) => sum + parseCentavos(a.amount)!, 0),
                  )}{" "}
                  · {g.priority === "required" ? "Obrigatória" : "Flexível"}
                  {g.targetDate
                    ? ` · prazo ${g.targetDate.split("-").reverse().join("/")}`
                    : ""}
                </Text>
                <Button variant="outline" onPress={() => editGoal(g)}>
                  Editar
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onPress={() =>
                    Alert.alert("Arquivar meta?", g.name, [
                      { text: "Cancelar", style: "cancel" },
                      {
                        text: "Arquivar",
                        onPress: () =>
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
                          ),
                      },
                    ])
                  }
                >
                  Arquivar
                </Button>
              </View>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Dinheiro separado</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <Text className={muted}>
            Separe valores da conta para a reserva ou uma meta. Use zero para
            liberar o valor.
          </Text>
          {summary.rows.map((a) => (
            <Text className={text} key={a.accountId}>
              {a.name} · {a.holder}: saldo {money(a.balance)} · separado{" "}
              {money(a.allocated)} · livre {money(a.free)}
              {plan.policy?.reserveInUse
                ? ` · disponível usando reserva ${money(a.available)}`
                : ""}
            </Text>
          ))}
          {summary.warnings.map((w) => (
            <Text className={text} key={w}>
              {w}
            </Text>
          ))}
          <View>
            <Label>Conta</Label>
            <Select
              value={allocationAccount}
              onValueChange={setAllocationAccount}
              options={accountOptions}
            />
          </View>
          <View>
            <Label>Destino</Label>
            <Select
              value={allocationKind}
              onValueChange={setAllocationKind}
              options={[
                { value: "reserve", label: "Reserva de emergência" },
                { value: "goal", label: "Meta" },
              ]}
            />
          </View>
          {allocationKind === "goal" && (
            <View>
              <Label>Meta</Label>
              <Select
                value={allocationGoal}
                onValueChange={setAllocationGoal}
                options={goals.map((g) => ({ value: g.id, label: g.name }))}
              />
            </View>
          )}
          <Field
            label="Valor a manter separado (R$)"
            value={allocationAmount}
            onChange={setAllocationAmount}
            keyboard="decimal-pad"
          />
          <Button disabled={busy} onPress={allocate}>
            Atualizar valor separado
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Simular compra</CardTitle>
        </CardHeader>
        <CardContent className="gap-3">
          <Text className={muted}>
            Informe as condições reais. A simulação não cadastra nem paga a
            compra.
          </Text>
          <View>
            <Label>Forma de pagamento</Label>
            <Select
              value={method}
              onValueChange={(v) => {
                setMethod(v);
                setResult(null);
              }}
              options={[
                { value: "cash", label: "À vista pela conta" },
                { value: "card", label: "Cartão de crédito" },
              ]}
            />
          </View>
          <Field
            label="Valor total da oferta (R$)"
            value={purchaseAmount}
            onChange={(v) => {
              setPurchaseAmount(v);
              setResult(null);
            }}
            keyboard="decimal-pad"
          />
          <Field
            label="Data da compra (AAAA-MM-DD)"
            value={purchaseDate}
            onChange={(v) => {
              setPurchaseDate(v);
              setResult(null);
            }}
          />
          <View>
            <Label>Conta para pagamento</Label>
            <Select
              value={purchaseAccount}
              onValueChange={(v) => {
                setPurchaseAccount(v);
                setResult(null);
              }}
              options={accountOptions}
            />
          </View>
          {method === "card" && (
            <>
              <View>
                <Label>Cartão</Label>
                <Select
                  value={card}
                  onValueChange={(v) => {
                    setCard(v);
                    setResult(null);
                  }}
                  options={cards}
                />
              </View>
              <Field
                label="Quantidade de parcelas"
                value={count}
                onChange={(v) => {
                  setCount(v);
                  setResult(null);
                }}
                keyboard="numeric"
              />
              <Field
                label="Entrada pela conta (R$)"
                value={entry}
                onChange={(v) => {
                  setEntry(v);
                  setResult(null);
                }}
                keyboard="decimal-pad"
              />
              <Field
                label="Limite disponível (R$), opcional"
                value={cardLimit}
                onChange={(v) => {
                  setCardLimit(v);
                  setResult(null);
                }}
                keyboard="decimal-pad"
              />
            </>
          )}
          <Button onPress={simulate}>Simular</Button>
          {!!previousResult && (
            <View className="gap-2 rounded-xl border border-border p-3 dark:border-borderDark">
              <Text className={`${text} font-semibold`}>
                Cenário guardado para comparação
              </Text>
              <Text className={text}>
                Total {money(previousResult.total)} · saldo estimado{" "}
                {money(previousResult.scenario.projectedBalance)} · menor saldo{" "}
                {money(previousResult.scenario.minimumBalance)}
              </Text>
              <Text className={muted}>
                Até {previousResult.endDate.split("-").reverse().join("/")} ·{" "}
                {previousResult.installments.length
                  ? `${previousResult.installments.length} parcelas`
                  : "à vista"}
              </Text>
              <Button variant="outline" onPress={() => setPreviousResult(null)}>
                Limpar comparação
              </Button>
            </View>
          )}
          {!!result && (
            <View className="gap-2 rounded-xl border border-border p-3 dark:border-borderDark">
              <Text className={`${text} font-semibold`}>
                Comparação até {result.endDate.split("-").reverse().join("/")}
              </Text>
              <Text className={text}>
                Sem a compra: saldo estimado{" "}
                {money(result.baseline.projectedBalance)} · menor saldo{" "}
                {money(result.baseline.minimumBalance)}
              </Text>
              <Text className={text}>
                Com a compra: saldo estimado{" "}
                {money(result.scenario.projectedBalance)} · menor saldo{" "}
                {money(result.scenario.minimumBalance)}
              </Text>
              <Text className={text}>
                Valor total: {money(result.total)}
                {result.entry > 0 ? ` · entrada ${money(result.entry)}` : ""}
                {result.installments.length
                  ? ` · ${result.installments.length} parcelas, primeira ${money(result.installments[0].value)} em ${result.installments[0].due.split("-").reverse().join("/")}`
                  : ""}
              </Text>
              {result.limitInsufficient !== null && (
                <Text className={text}>
                  {result.limitInsufficient
                    ? "O valor financiado supera o limite informado."
                    : "O limite informado cobre o valor financiado; confirme as condições com o banco."}
                </Text>
              )}
              {impact && (
                <Text className={text}>
                  Valores protegidos: {money(impact.protectedTotal)} · menor
                  saldo após proteção: {money(impact.minimumAfterProtected)}
                  {impact.minimumAfterProtected < 0
                    ? " · atenção: os valores protegidos podem ser afetados"
                    : ""}
                </Text>
              )}
              {impact?.warnings.map((w) => (
                <Text className={text} key={w}>
                  {w}
                </Text>
              ))}
              {diagnostics && (
                <View>
                  <Text className={`${text} font-semibold`}>
                    Fluxo mensal estimado
                  </Text>
                  {diagnostics.rows.map((row) => (
                    <Text className={text} key={row.month}>
                      {row.month}: entradas {money(row.income)} · saídas{" "}
                      {money(row.expense)} · sobra {money(row.remainder)}
                      {row.afterPolicy === null
                        ? " · defina margem e aporte para comparar"
                        : ` · após margem e aporte ${money(row.afterPolicy)}`}
                    </Text>
                  ))}
                  <Text className={muted}>{diagnostics.reason}</Text>
                </View>
              )}
              <Text className={muted}>{result.warnings.join(" ")}</Text>
              <Button
                variant="outline"
                onPress={() => setPreviousResult(result)}
              >
                Guardar cenário para comparar
              </Button>
            </View>
          )}
        </CardContent>
      </Card>
    </ScrollView>
  );
}
