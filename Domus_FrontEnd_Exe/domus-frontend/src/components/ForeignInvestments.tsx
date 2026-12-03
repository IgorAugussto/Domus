import { RangeFilters, useRangeFilters } from "./RangeFilters";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Globe2, RefreshCw } from "lucide-react";
import {
  fetchDollarQuote,
  type DollarQuote,
} from "../../../../shared/financial-intelligence/exchange";
import {
  foreignAssetTotal,
  type ForeignSnapshot,
} from "../../../../shared/financial-intelligence/foreign";
import {
  parseCentavos,
  sumCentavos,
  type Centavos,
} from "../../../../shared/financial-intelligence";
import {
  financialAccountService,
  normalizeMoney,
  type FinancialAccount,
} from "../service/financialAccountService";
import { foreignInvestmentService } from "../service/foreignInvestmentService";
import { newRequestKey } from "../service/cashMovementService";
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
function Field({
  label,
  id,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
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
    [quoteBusy, setQuoteBusy] = useState(false);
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
  useEffect(() => {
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
  }, [loadQuote]);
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
  const openWallet = (e: FormEvent) => {
    e.preventDefault();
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
  const adjustWallet = (e: FormEvent) => {
    e.preventDefault();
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
  const buy = (e: FormEvent) => {
    e.preventDefault();
    const brlValue = normalizeMoney(spentBrl),
      usdValue = normalizeMoney(receivedUsd);
    if (
      !account ||
      brlValue === null ||
      usdValue === null ||
      Number(brlValue) <= 0 ||
      Number(usdValue) <= 0
    ) {
      setMessage(
        "Informe a conta, o total pago em reais e os dólares recebidos.",
      );
      return;
    }
    void run(async () => {
      await foreignInvestmentService.buyUsd({
        accountId: account,
        brl: brlValue,
        usd: usdValue,
        date: purchaseDate,
        key: buyKey.current,
      });
      buyKey.current = newRequestKey();
      setSpentBrl("");
      setReceivedUsd("");
    }, "Compra registrada: saldo em reais atualizado e dólares adicionados.");
  };
  const addAsset = (e: FormEvent) => {
    e.preventDefault();
    const value = normalizeMoney(assetValue),
      spent = source === "wallet" ? normalizeMoney(assetSpent) : "0";
    const qty = quantity.trim().replace(",", ".");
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
  const saveValue = (e: FormEvent) => {
    e.preventDefault();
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
  const removeAsset = (id: string, spent: string) => {
    const message =
      Number(spent) > 0
        ? "Desfazer o registro devolve os dólares usados na compra para o saldo. Isso não registra uma venda. Continuar?"
        : "Remover este ativo da lista? Isso não altera seu saldo em dólares.";
    if (!window.confirm(message)) return;
    const key = removeKeys.current[id] ?? newRequestKey();
    removeKeys.current[id] = key;
    void run(async () => {
      await foreignInvestmentService.removeAsset(id, key);
      setValueId((current) => (current === id ? "" : current));
    }, "Registro do ativo removido.");
  };
  const reverse = (id: string) => {
    if (
      !window.confirm(
        "Estornar esta compra? Os dólares serão removidos e o valor em reais voltará para a conta.",
      )
    )
      return;
    const key = reverseKeys.current[id] ?? newRequestKey();
    reverseKeys.current[id] = key;
    void run(
      () => foreignInvestmentService.reverseBuy(id, key),
      "Compra estornada.",
    );
  };
  if (loading) return <p>Carregando investimentos internacionais...</p>;
  if (!data)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Internacional</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="status">
            Não foi possível carregar a carteira internacional. Confira sua
            conexão e se o aplicativo está atualizado.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => {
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
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Globe2 size={21} style={{ color: "var(--financial-trust)" }} />
        <h2 className="text-xl font-bold">Investimentos no exterior</h2>
      </div>
      {message && <p role="status">{message}</p>}
      <Card>
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">
                Dólar de referência · Banco Central (PTAX)
              </p>
              {quote ? (
                <>
                  <p className="text-xl font-bold">
                    {brl(quote.sell)}{" "}
                    <span className="text-sm font-normal">por US$ 1</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cotação de venda divulgada em {date(quote.quotedAt)} às{" "}
                    {quote.quotedAt.slice(11, 16)}. Não representa
                    necessariamente o valor cobrado pelo seu banco.
                  </p>
                  {quoteError && (
                    <p className="text-xs text-muted-foreground">
                      Não foi possível atualizar; exibindo a última cotação
                      consultada.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm">
                  {quoteError
                    ? "Cotação indisponível agora. Você ainda pode registrar os valores efetivos."
                    : "Consultando cotação..."}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={quoteBusy}
              onClick={() => void loadQuote()}
            >
              <RefreshCw size={16} /> Atualizar
            </Button>
          </div>
        </CardContent>
      </Card>
      {!data.wallet ? (
        <Card>
          <CardHeader>
            <CardTitle>Comece pelo seu saldo em dólar</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">
              Informe quantos dólares você já possui disponíveis. Se ainda não
              tem, informe 0. Não inclua compras que você pretende registrar em
              seguida. Esse saldo inicial não movimenta sua conta em reais.
            </p>
            <form
              onSubmit={openWallet}
              className="flex flex-wrap items-end gap-3"
            >
              <Field
                id="usd-opening"
                label="Saldo atual (US$)"
                value={opening}
                onChange={setOpening}
                placeholder="0,00"
              />
              <Button disabled={busy}>Confirmar saldo inicial</Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <Card>
              <CardContent className="pt-5">
                <p className="text-sm text-muted-foreground">
                  Dólares disponíveis
                </p>
                <p className="text-xl font-bold">
                  {balance === null ? "Indisponível" : usd(balance)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Saldo livre para investir
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2"
                  onClick={() => {
                    setShowAdjust(!showAdjust);
                    setAdjustBalance(data.wallet?.balanceUsd ?? "");
                  }}
                >
                  Conferir saldo
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-sm text-muted-foreground">
                  Ativos no exterior
                </p>
                <p className="text-xl font-bold">
                  {invested === null ? "Indisponível" : usd(invested)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Soma dos valores informados por você
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="text-sm text-muted-foreground">Total em dólar</p>
                <p className="text-xl font-bold">
                  {total === null ? "Indisponível" : usd(total)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {total !== null && quote
                    ? `Estimativa com PTAX: ${brl((total / 100) * quote.sell)} em reais, sem impostos ou taxas`
                    : "Equivalente em reais indisponível sem cotação"}
                </p>
              </CardContent>
            </Card>
          </div>
          {showAdjust && (
            <Card>
              <CardHeader>
                <CardTitle>Corrigir saldo em dólares</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-sm text-muted-foreground">
                  Informe o saldo real mostrado na corretora. Essa correção não
                  movimenta sua conta em reais e fica registrada no histórico.
                </p>
                <form
                  onSubmit={adjustWallet}
                  className="flex flex-wrap items-end gap-3"
                >
                  <Field
                    id="usd-adjust"
                    label="Saldo real (US$)"
                    value={adjustBalance}
                    onChange={setAdjustBalance}
                  />
                  <Button disabled={busy}>Salvar ajuste</Button>
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setShowAdjust(false)}
                  >
                    Cancelar
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
          <details className="space-y-3">
            <summary
              className="cursor-pointer font-semibold"
              style={{ color: "var(--financial-trust)" }}
            >
              Comprar dólares
            </summary>{" "}
            <Card>
              <CardHeader>
                <CardTitle>Comprar dólares</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-sm text-muted-foreground">
                  Informe o total realmente pago, incluindo taxas, e os dólares
                  recebidos. O valor em reais será descontado da conta
                  escolhida. Registre apenas compras que ainda não estejam
                  incluídas no saldo informado da conta.
                </p>
                <form onSubmit={buy} className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Conta de origem</Label>
                    <Choice
                      value={account}
                      onChange={setAccount}
                      options={accounts.map((a) => ({
                        value: String(a.account_id),
                        label: `${a.name} · ${a.holder_name}`,
                      }))}
                    />
                  </div>
                  <Field
                    id="usd-brl"
                    label="Total pago (R$)"
                    value={spentBrl}
                    onChange={setSpentBrl}
                    placeholder="Ex.: 550,00"
                  />
                  <Field
                    id="usd-received"
                    label="Dólares recebidos (US$)"
                    value={receivedUsd}
                    onChange={setReceivedUsd}
                    placeholder="Ex.: 100,00"
                  />
                  <Field
                    id="usd-date"
                    label="Data da compra"
                    type="date"
                    value={purchaseDate}
                    onChange={setPurchaseDate}
                  />
                  <Button disabled={busy}>Registrar compra de dólares</Button>
                </form>
              </CardContent>
            </Card>
          </details>
          <details className="space-y-3">
            <summary
              className="cursor-pointer font-semibold"
              style={{ color: "var(--financial-trust)" }}
            >
              Adicionar investimento estrangeiro
            </summary>{" "}
            <Card>
              <CardHeader>
                <CardTitle>Adicionar investimento estrangeiro</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={addAsset} className="grid gap-3 md:grid-cols-2">
                  <Field
                    id="foreign-name"
                    label="Nome do investimento"
                    value={assetName}
                    onChange={setAssetName}
                    placeholder="Ex.: fundo de índice"
                  />
                  <Field
                    id="foreign-symbol"
                    label="Código ou símbolo (opcional)"
                    value={symbol}
                    onChange={setSymbol}
                    placeholder="Ex.: ETF"
                  />
                  <div className="space-y-1">
                    <Label>Tipo</Label>
                    <Choice
                      value={kind}
                      onChange={setKind}
                      options={[
                        { value: "stock", label: "Ação" },
                        { value: "etf", label: "ETF" },
                        { value: "fund", label: "Fundo" },
                        { value: "other", label: "Outro" },
                      ]}
                    />
                  </div>
                  <Field
                    id="foreign-quantity"
                    label="Quantidade de cotas ou ações (opcional)"
                    value={quantity}
                    onChange={setQuantity}
                    placeholder="Ex.: 2,5"
                  />
                  <Field
                    id="foreign-value"
                    label="Valor atual total (US$)"
                    value={assetValue}
                    onChange={setAssetValue}
                    placeholder="Ex.: 120,00"
                  />
                  <Field
                    id="foreign-date"
                    label="Data do valor informado"
                    value={assetDate}
                    onChange={setAssetDate}
                    type="date"
                  />
                  <div className="space-y-1">
                    <Label>Como adquiriu?</Label>
                    <Choice
                      value={source}
                      onChange={setSource}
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
                  </div>
                  {source === "wallet" && (
                    <>
                      <Field
                        id="foreign-spent"
                        label="Dólares usados na compra (US$)"
                        value={assetSpent}
                        onChange={setAssetSpent}
                      />
                      <Field
                        id="foreign-purchase-date"
                        label="Data da compra do investimento"
                        value={assetPurchaseDate}
                        onChange={setAssetPurchaseDate}
                        type="date"
                      />
                    </>
                  )}
                  <p className="text-sm text-muted-foreground md:col-span-2">
                    {source === "existing"
                      ? "Um investimento que você já possuía não desconta novamente do saldo em dólar."
                      : "O valor usado na compra será descontado do saldo em dólar disponível."}{" "}
                    O valor atual é informado manualmente.
                  </p>
                  <Button disabled={busy}>Adicionar investimento</Button>
                </form>
              </CardContent>
            </Card>
          </details>
          <Card>
            <CardHeader>
              <CardTitle>Seus ativos no exterior</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3"><RangeFilters filters={rangeFilters} description="Filtrar pela data da avaliação e pelo valor atual (USD)." />{data.assets.length>0 && !data.assets.some(asset=>rangeFilters.matches(asset.valuationDate,Number(asset.valueUsd))) && <p className="text-sm text-muted-foreground">Nenhum ativo corresponde aos filtros.</p>}
              {data.assets.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Você ainda não cadastrou ativos no exterior.
                </p>
              ) : (
                data.assets.filter(asset=>rangeFilters.matches(asset.valuationDate,Number(asset.valueUsd))).map((asset) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                    key={asset.id}
                  >
                    <div>
                      <p className="font-semibold">
                        {asset.name}
                        {asset.symbol ? ` · ${asset.symbol}` : ""}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {kinds[asset.kind]}
                        {asset.quantity
                          ? ` · ${asset.quantity} cotas ou ações`
                          : ""}{" "}
                        · valor informado em {date(asset.valuationDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <strong>{usd(parseCentavos(asset.valueUsd)!)}</strong>
                      <Button
                        variant="outline"
                        type="button"
                        onClick={() => {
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
                        type="button"
                        disabled={busy}
                        onClick={() => removeAsset(asset.id, asset.spentUsd)}
                      >
                        Remover
                      </Button>
                    </div>
                  </div>
                ))
              )}
              {valueId && (
                <form
                  onSubmit={saveValue}
                  className="grid gap-3 rounded-xl border p-3 md:grid-cols-2"
                >
                  <p className="font-semibold md:col-span-2">
                    Atualizar {data.assets.find((a) => a.id === valueId)?.name}
                  </p>
                  <Field
                    id="foreign-update-value"
                    label="Novo valor total (US$)"
                    value={updatedValue}
                    onChange={setUpdatedValue}
                  />
                  <Field
                    id="foreign-update-date"
                    label="Data do valor"
                    value={valueDate}
                    onChange={setValueDate}
                    type="date"
                  />
                  <div className="flex gap-2">
                    <Button disabled={busy}>Salvar valor</Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setValueId("")}
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
          <details className="space-y-3">
            <summary className="cursor-pointer font-semibold">
              Histórico em dólar
            </summary>{" "}
            <Card>
              <CardHeader>
                <CardTitle>Histórico em dólar</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.operations.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhuma movimentação em dólar registrada.
                  </p>
                ) : (
                  data.operations.slice(0, 20).map((op) => (
                    <div
                      key={op.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm"
                    >
                      <div>
                        <p className="font-medium">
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
                        </p>
                        <p className="text-muted-foreground">
                          {date(op.date)}
                          {op.accountId
                            ? ` · ${accounts.find((a) => String(a.account_id) === op.accountId)?.name ?? "Conta"}`
                            : ""}
                          {op.brlDelta ? ` · ${brl(Number(op.brlDelta))}` : ""}
                          {op.confirmedUsd !== null ? ` · saldo confirmado ${usd(parseCentavos(op.confirmedUsd)!)}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <strong>{op.kind === "adjust_usd" ? "Diferença: " : ""}{usd(parseCentavos(op.usdDelta)!)}</strong>
                        {op.kind === "buy_usd" && !op.reversed && (
                          <Button
                            variant="outline"
                            type="button"
                            disabled={busy}
                            onClick={() => reverse(op.id)}
                          >
                            Estornar
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
                {data.operations.length > 20 && (
                  <p className="text-xs text-muted-foreground">
                    Mostrando as 20 movimentações mais recentes.
                  </p>
                )}
              </CardContent>
            </Card>{" "}
          </details>
        </>
      )}
    </div>
  );
}
