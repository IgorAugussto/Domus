import { RangeFilters, useRangeFilters } from "@/components/RangeFilters";
import { useCallback, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  fetchDollarQuote,
  type DollarQuote,
} from "../../shared/financial-intelligence/exchange";
import {
  foreignAssetTotal,
  type ForeignSnapshot,
} from "../../shared/financial-intelligence/foreign";
import {
  parseCentavos,
  sumCentavos,
  type Centavos,
} from "../../shared/financial-intelligence";
import {
  financialAccountService,
  normalizeMoney,
  type FinancialAccount,
} from "../services/financialAccountService";
import { foreignInvestmentService } from "../services/foreignInvestmentService";
import { newRequestKey } from "../services/cashMovementService";
import { Button } from "./ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/Card";
import { Input } from "./ui/Input";
import { Label } from "./ui/Label";
import { Select } from "./ui/Select";

const usd = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "USD" });
const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const date = (value: string) =>
  value.slice(0, 10).split("-").reverse().join("/");
const errorText = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  "message" in e &&
  typeof e.message === "string"
    ? e.message
    : "Confira os dados e tente novamente.";
const kinds: Record<string, string> = {
  stock: "Ação",
  etf: "ETF",
  fund: "Fundo",
  other: "Outro",
};
const text = "text-cardForeground dark:text-cardForegroundDark",
  muted = "text-sm text-mutedForeground dark:text-mutedForegroundDark";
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
  keyboard?: "default" | "decimal-pad";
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

export function ForeignInvestments() {
  const rangeFilters=useRangeFilters();
  const [data, setData] = useState<ForeignSnapshot | null>(null),
    [accounts, setAccounts] = useState<FinancialAccount[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [quote, setQuote] = useState<DollarQuote | null>(null),
    [quoteError, setQuoteError] = useState(false),
    [quoteBusy, setQuoteBusy] = useState(false),
    [showBuy, setShowBuy] = useState(false),
    [showAsset, setShowAsset] = useState(false),
    [showHistory, setShowHistory] = useState(false);
  const [opening, setOpening] = useState(""),
    [adjustBalance, setAdjustBalance] = useState(""),
    [showAdjust, setShowAdjust] = useState(false),
    [account, setAccount] = useState(""),
    [spentBrl, setSpentBrl] = useState(""),
    [receivedUsd, setReceivedUsd] = useState(""),
    [purchaseDate, setPurchaseDate] = useState(today);
  const [assetName, setAssetName] = useState(""),
    [symbol, setSymbol] = useState(""),
    [kind, setKind] = useState("stock"),
    [quantity, setQuantity] = useState(""),
    [assetValue, setAssetValue] = useState(""),
    [assetDate, setAssetDate] = useState(today),
    [assetPurchaseDate, setAssetPurchaseDate] = useState(today),
    [source, setSource] = useState("existing"),
    [assetSpent, setAssetSpent] = useState("");
  const [valueId, setValueId] = useState(""),
    [updatedValue, setUpdatedValue] = useState(""),
    [valueDate, setValueDate] = useState(today);
  const adjustKey = useRef(newRequestKey()),
    buyKey = useRef(newRequestKey()),
    assetKey = useRef(newRequestKey()),
    valueKey = useRef(newRequestKey()),
    reverseKeys = useRef<Record<string, string>>({}),
    removeKeys = useRef<Record<string, string>>({});
  const load = useCallback(async () => {
    const [foreign, bankAccounts] = await Promise.all([
      foreignInvestmentService.snapshot(),
      financialAccountService.list(),
    ]);
    setData(foreign);
    setAccounts(bankAccounts);
  }, []);
  const loadQuote = useCallback(async () => {
    setQuoteBusy(true);
    try {
      setQuote(await fetchDollarQuote(today()));
      setQuoteError(false);
    } catch {
      setQuoteError(true);
    } finally {
      setQuoteBusy(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([
        foreignInvestmentService.snapshot(),
        financialAccountService.list(),
      ])
        .then(([foreign, bankAccounts]) => {
          if (active) {
            setData(foreign);
            setAccounts(bankAccounts);
          }
        })
        .catch((e) => {
          if (active) setMessage(errorText(e));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      void loadQuote();
      return () => {
        active = false;
      };
    }, [loadQuote]),
  );
  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
      await load();
      setMessage(success);
    } catch (e) {
      setMessage(
        `${errorText(e)} Em caso de falha de conexão, confira o histórico antes de tentar novamente.`,
      );
    } finally {
      setBusy(false);
    }
  };
  const openWallet = () => {
    const value = normalizeMoney(opening);
    if (value === null || Number(value) < 0) {
      setMessage(
        "Informe seu saldo atual em dólares; use zero se ainda não tiver dólares.",
      );
      return;
    }
    void run(
      () => foreignInvestmentService.openWallet(value),
      "Saldo inicial em dólares registrado.",
    );
  };
  const adjustWallet = () => {
    const value = normalizeMoney(adjustBalance);
    if (value === null || Number(value) < 0) {
      setMessage("Informe o saldo real em dólares.");
      return;
    }
    void run(async () => {
      await foreignInvestmentService.adjustWallet(value, adjustKey.current);
      adjustKey.current = newRequestKey();
      setShowAdjust(false);
      setAdjustBalance("");
    }, "Saldo em dólares ajustado.");
  };
  const buy = () => {
    const b = normalizeMoney(spentBrl),
      u = normalizeMoney(receivedUsd);
    if (
      !account ||
      b === null ||
      u === null ||
      Number(b) <= 0 ||
      Number(u) <= 0
    ) {
      setMessage(
        "Informe a conta, o total pago em reais e os dólares recebidos.",
      );
      return;
    }
    void run(async () => {
      await foreignInvestmentService.buyUsd({
        accountId: account,
        brl: b,
        usd: u,
        date: purchaseDate,
        key: buyKey.current,
      });
      buyKey.current = newRequestKey();
      setSpentBrl("");
      setReceivedUsd("");
    }, "Compra registrada: saldo em reais atualizado e dólares adicionados.");
  };
  const addAsset = () => {
    const value = normalizeMoney(assetValue),
      spent = source === "wallet" ? normalizeMoney(assetSpent) : "0",
      qty = quantity.trim().replace(",", ".");
    if (
      !assetName.trim() ||
      value === null ||
      Number(value) < 0 ||
      spent === null ||
      (source === "wallet" && Number(spent) <= 0) ||
      (qty && (!/^\d{1,12}(?:\.\d{1,8})?$/.test(qty) || Number(qty) <= 0))
    ) {
      setMessage(
        "Confira o nome, o valor em dólar, a quantidade e o valor usado na compra.",
      );
      return;
    }
    void run(async () => {
      await foreignInvestmentService.createAsset({
        name: assetName.trim(),
        symbol: symbol.trim(),
        kind,
        quantity: qty || null,
        value,
        date: assetDate,
        spent,
        purchaseDate: source === "wallet" ? assetPurchaseDate : null,
        key: assetKey.current,
      });
      assetKey.current = newRequestKey();
      setAssetName("");
      setSymbol("");
      setQuantity("");
      setAssetValue("");
      setAssetSpent("");
    }, "Investimento estrangeiro adicionado.");
  };
  const saveValue = () => {
    const value = normalizeMoney(updatedValue);
    if (!valueId || value === null || Number(value) < 0) {
      setMessage("Escolha o ativo e informe o valor atual em dólar.");
      return;
    }
    void run(async () => {
      await foreignInvestmentService.updateValue(
        valueId,
        value,
        valueDate,
        valueKey.current,
      );
      valueKey.current = newRequestKey();
      setValueId("");
      setUpdatedValue("");
    }, "Valor atualizado e histórico preservado.");
  };
  const removeAsset = (id: string, spent: string) =>
    Alert.alert(
      "Remover investimento?",
      Number(spent) > 0
        ? "Desfazer o registro devolve os dólares usados na compra. Isso não registra uma venda."
        : "O registro será removido sem alterar o saldo em dólares.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Remover",
          onPress: () => {
            const key = removeKeys.current[id] ?? newRequestKey();
            removeKeys.current[id] = key;
            void run(async () => {
              await foreignInvestmentService.removeAsset(id, key);
              setValueId((current) => (current === id ? "" : current));
            }, "Registro do ativo removido.");
          },
        },
      ],
    );
  const reverse = (id: string) =>
    Alert.alert(
      "Estornar compra?",
      "Os dólares serão removidos e o valor em reais voltará para a conta.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Estornar",
          onPress: () => {
            const key = reverseKeys.current[id] ?? newRequestKey();
            reverseKeys.current[id] = key;
            void run(
              () => foreignInvestmentService.reverseBuy(id, key),
              "Compra estornada.",
            );
          },
        },
      ],
    );
  if (loading)
    return (
      <Text className={text}>Carregando investimentos internacionais...</Text>
    );
  if (!data)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Internacional</CardTitle>
        </CardHeader>
        <CardContent>
          <Text className={text}>
            Não foi possível carregar a carteira internacional. Confira sua
            conexão e se o aplicativo está atualizado.
          </Text>
          <Button
            variant="outline"
            onPress={() => {
              setLoading(true);
              void load()
                .catch(() => setMessage("Não foi possível carregar."))
                .finally(() => setLoading(false));
            }}
          >
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  const invested = foreignAssetTotal(data.assets),
    balance = data.wallet ? parseCentavos(data.wallet.balanceUsd) : null,
    total =
      invested === null || balance === null
        ? null
        : sumCentavos([invested, balance] as Centavos[]);
  return (
    <View className="gap-4">
      <Text className={`${text} text-xl font-bold`}>
        Investimentos no exterior
      </Text>
      {!!message && (
        <Text accessibilityLiveRegion="polite" className={text}>
          {message}
        </Text>
      )}
      <Card>
        <CardContent className="gap-2 pt-4">
          <Text className={muted}>
            Dólar de referência · Banco Central (PTAX)
          </Text>
          {quote ? (
            <>
              <Text className={`${text} text-xl font-bold`}>
                {brl(quote.sell)} por US$ 1
              </Text>
              <Text className={muted}>
                Cotação de venda divulgada em {date(quote.quotedAt)} às{" "}
                {quote.quotedAt.slice(11, 16)}. Seu banco pode cobrar um valor
                diferente.
              </Text>
              {quoteError && (
                <Text className={muted}>
                  Não foi possível atualizar; exibindo a última cotação
                  consultada.
                </Text>
              )}
            </>
          ) : (
            <Text className={text}>
              {quoteError
                ? "Cotação indisponível agora. Você ainda pode registrar os valores efetivos."
                : "Consultando cotação..."}
            </Text>
          )}
          <Button
            variant="outline"
            disabled={quoteBusy}
            onPress={() => void loadQuote()}
          >
            Atualizar cotação
          </Button>
        </CardContent>
      </Card>
      {!data.wallet ? (
        <Card>
          <CardHeader>
            <CardTitle>Comece pelo seu saldo em dólar</CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <Text className={muted}>
              Informe quantos dólares você já possui disponíveis. Se ainda não
              tem, informe 0. Não inclua compras que você pretende registrar em
              seguida. O saldo inicial não movimenta sua conta em reais.
            </Text>
            <Field
              label="Saldo atual (US$)"
              value={opening}
              onChange={setOpening}
              keyboard="decimal-pad"
              placeholder="0,00"
            />
            <Button disabled={busy} onPress={openWallet}>
              Confirmar saldo inicial
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="gap-2 pt-4">
              <Text className={muted}>Dólares disponíveis</Text>
              <Text className={`${text} text-lg font-bold`}>
                {balance === null ? "Indisponível" : usd(balance)}
              </Text>
              <Text className={muted}>
                Ativos no exterior:{" "}
                {invested === null ? "Indisponível" : usd(invested)}
              </Text>
              <Text className={text}>
                Total em dólar: {total === null ? "Indisponível" : usd(total)}
              </Text>
              <Text className={muted}>
                {total !== null && quote
                  ? `Estimativa com PTAX: ${brl((total / 100) * quote.sell)} em reais, sem impostos ou taxas`
                  : "Equivalente em reais indisponível sem cotação"}
              </Text>
              <Button
                variant="outline"
                onPress={() => {
                  setShowAdjust(!showAdjust);
                  setAdjustBalance(data.wallet?.balanceUsd ?? "");
                }}
              >
                Conferir saldo
              </Button>
            </CardContent>
          </Card>
          {showAdjust && (
            <Card>
              <CardHeader>
                <CardTitle>Corrigir saldo em dólares</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <Text className={muted}>
                  Informe o saldo real mostrado na corretora. A correção não
                  movimenta sua conta em reais e fica registrada no histórico.
                </Text>
                <Field
                  label="Saldo real (US$)"
                  value={adjustBalance}
                  onChange={setAdjustBalance}
                  keyboard="decimal-pad"
                />
                <Button disabled={busy} onPress={adjustWallet}>
                  Salvar ajuste
                </Button>
                <Button variant="outline" onPress={() => setShowAdjust(false)}>
                  Cancelar
                </Button>
              </CardContent>
            </Card>
          )}
          <Button variant="outline" onPress={() => setShowBuy(!showBuy)}>
            {showBuy ? "Fechar compra de dólares" : "Comprar dólares"}
          </Button>
          {showBuy && (
            <Card>
              <CardHeader>
                <CardTitle>Comprar dólares</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <Text className={muted}>
                  Informe o total realmente pago, incluindo taxas, e os dólares
                  recebidos. O valor em reais será descontado da conta
                  escolhida. Registre apenas compras que ainda não estejam
                  incluídas no saldo informado da conta.
                </Text>
                <View>
                  <Label>Conta de origem</Label>
                  <Select
                    value={account}
                    onValueChange={setAccount}
                    options={accounts.map((a) => ({
                      value: String(a.account_id),
                      label: `${a.name} · ${a.holder_name}`,
                    }))}
                  />
                </View>
                <Field
                  label="Total pago (R$)"
                  value={spentBrl}
                  onChange={setSpentBrl}
                  keyboard="decimal-pad"
                  placeholder="Ex.: 550,00"
                />
                <Field
                  label="Dólares recebidos (US$)"
                  value={receivedUsd}
                  onChange={setReceivedUsd}
                  keyboard="decimal-pad"
                  placeholder="Ex.: 100,00"
                />
                <Field
                  label="Data da compra (AAAA-MM-DD)"
                  value={purchaseDate}
                  onChange={setPurchaseDate}
                />
                <Button disabled={busy} onPress={buy}>
                  Registrar compra de dólares
                </Button>
              </CardContent>
            </Card>
          )}
          <Button variant="outline" onPress={() => setShowAsset(!showAsset)}>
            {showAsset
              ? "Fechar cadastro"
              : "Adicionar investimento estrangeiro"}
          </Button>
          {showAsset && (
            <Card>
              <CardHeader>
                <CardTitle>Adicionar investimento estrangeiro</CardTitle>
              </CardHeader>
              <CardContent className="gap-3">
                <Field
                  label="Nome do investimento"
                  value={assetName}
                  onChange={setAssetName}
                  placeholder="Ex.: fundo de índice"
                />
                <Field
                  label="Código ou símbolo (opcional)"
                  value={symbol}
                  onChange={setSymbol}
                />
                <View>
                  <Label>Tipo</Label>
                  <Select
                    value={kind}
                    onValueChange={setKind}
                    options={[
                      { value: "stock", label: "Ação" },
                      { value: "etf", label: "ETF" },
                      { value: "fund", label: "Fundo" },
                      { value: "other", label: "Outro" },
                    ]}
                  />
                </View>
                <Field
                  label="Quantidade de cotas ou ações (opcional)"
                  value={quantity}
                  onChange={setQuantity}
                  keyboard="decimal-pad"
                />
                <Field
                  label="Valor atual total (US$)"
                  value={assetValue}
                  onChange={setAssetValue}
                  keyboard="decimal-pad"
                />
                <Field
                  label="Data do valor informado (AAAA-MM-DD)"
                  value={assetDate}
                  onChange={setAssetDate}
                />
                <View>
                  <Label>Como adquiriu?</Label>
                  <Select
                    value={source}
                    onValueChange={setSource}
                    options={[
                      {
                        value: "existing",
                        label: "Já possuo esse investimento",
                      },
                      {
                        value: "wallet",
                        label: "Comprei usando meu saldo em dólar",
                      },
                    ]}
                  />
                </View>
                {source === "wallet" && (
                  <>
                    <Field
                      label="Dólares usados na compra (US$)"
                      value={assetSpent}
                      onChange={setAssetSpent}
                      keyboard="decimal-pad"
                    />
                    <Field
                      label="Data da compra do investimento (AAAA-MM-DD)"
                      value={assetPurchaseDate}
                      onChange={setAssetPurchaseDate}
                    />
                  </>
                )}
                <Text className={muted}>
                  {source === "existing"
                    ? "Um investimento que você já possuía não desconta novamente do saldo em dólar."
                    : "O valor usado na compra será descontado do saldo em dólar disponível."}{" "}
                  O valor atual é informado manualmente.
                </Text>
                <Button disabled={busy} onPress={addAsset}>
                  Adicionar investimento
                </Button>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Seus ativos no exterior</CardTitle>
            </CardHeader>
            <CardContent className="gap-3"><RangeFilters filters={rangeFilters} description="Filtrar pela data da avaliação e pelo valor atual (USD)." />{data.assets.length>0 && !data.assets.some(asset=>rangeFilters.matches(asset.valuationDate,Number(asset.valueUsd))) && <Text className="text-slate-600 dark:text-slate-300">Nenhum ativo corresponde aos filtros.</Text>}
              {data.assets.length === 0 ? (
                <Text className={muted}>
                  Você ainda não cadastrou ativos no exterior.
                </Text>
              ) : (
                data.assets.filter(asset=>rangeFilters.matches(asset.valuationDate,Number(asset.valueUsd))).map((asset) => (
                  <View
                    className="gap-2 rounded-xl border border-border p-3 dark:border-borderDark"
                    key={asset.id}
                  >
                    <Text className={`${text} font-semibold`}>
                      {asset.name}
                      {asset.symbol ? ` · ${asset.symbol}` : ""}
                    </Text>
                    <Text className={muted}>
                      {kinds[asset.kind]}
                      {asset.quantity
                        ? ` · ${asset.quantity} cotas ou ações`
                        : ""}{" "}
                      · valor informado em {date(asset.valuationDate)}
                    </Text>
                    <Text className={`${text} font-bold`}>
                      {usd(parseCentavos(asset.valueUsd)!)}
                    </Text>
                    <Button
                      variant="outline"
                      onPress={() => {
                        if (valueId !== asset.id)
                          valueKey.current = newRequestKey();
                        setValueId(asset.id);
                        setUpdatedValue(asset.valueUsd);
                        setValueDate(today());
                      }}
                    >
                      Atualizar valor
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onPress={() => removeAsset(asset.id, asset.spentUsd)}
                    >
                      Remover
                    </Button>
                  </View>
                ))
              )}
              {!!valueId && (
                <View className="gap-3 rounded-xl border border-border p-3 dark:border-borderDark">
                  <Text className={`${text} font-semibold`}>
                    Atualizar {data.assets.find((a) => a.id === valueId)?.name}
                  </Text>
                  <Field
                    label="Novo valor total (US$)"
                    value={updatedValue}
                    onChange={setUpdatedValue}
                    keyboard="decimal-pad"
                  />
                  <Field
                    label="Data do valor (AAAA-MM-DD)"
                    value={valueDate}
                    onChange={setValueDate}
                  />
                  <Button disabled={busy} onPress={saveValue}>
                    Salvar valor
                  </Button>
                  <Button variant="outline" onPress={() => setValueId("")}>
                    Cancelar
                  </Button>
                </View>
              )}
            </CardContent>
          </Card>
          <Button
            variant="outline"
            onPress={() => setShowHistory(!showHistory)}
          >
            {showHistory ? "Fechar histórico" : "Histórico em dólar"}
          </Button>
          {showHistory && (
            <Card>
              <CardHeader>
                <CardTitle>Histórico em dólar</CardTitle>
              </CardHeader>
              <CardContent className="gap-2">
                {data.operations.length === 0 ? (
                  <Text className={muted}>
                    Nenhuma movimentação em dólar registrada.
                  </Text>
                ) : (
                  data.operations.slice(0, 20).map((op) => (
                    <View
                      key={op.id}
                      className="gap-2 rounded-xl border border-border p-3 dark:border-borderDark"
                    >
                      <Text className={`${text} font-semibold`}>
                        {op.kind === "buy_usd"
                          ? "Compra de dólares"
                          : op.kind === "buy_asset"
                            ? "Compra de investimento"
                            : op.kind === "reverse_asset"
                              ? "Registro de investimento desfeito"
                              : op.kind === "adjust_usd"
                                ? "Ajuste de saldo em dólar"
                                : "Estorno de compra de dólares"}
                        {op.reversed ? " · estornada" : ""}
                      </Text>
                      <Text className={muted}>
                        {date(op.date)}
                        {op.accountId
                          ? ` · ${accounts.find((a) => String(a.account_id) === op.accountId)?.name ?? "Conta"}`
                          : ""}
                        {op.brlDelta ? ` · ${brl(Number(op.brlDelta))}` : ""}
                        {op.confirmedUsd !== null ? ` · saldo confirmado ${usd(parseCentavos(op.confirmedUsd)!)}` : ""}
                      </Text>
                      <Text className={`${text} font-bold`}>
                        {op.kind === "adjust_usd" ? "Diferença: " : ""}{usd(parseCentavos(op.usdDelta)!)}
                      </Text>
                      {op.kind === "buy_usd" && !op.reversed && (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onPress={() => reverse(op.id)}
                        >
                          Estornar
                        </Button>
                      )}
                    </View>
                  ))
                )}
                {data.operations.length > 20 && (
                  <Text className={muted}>
                    Mostrando as 20 movimentações mais recentes.
                  </Text>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </View>
  );
}
