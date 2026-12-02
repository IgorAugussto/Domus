import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "../ui-components/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui-components/card";
import { titheService, type TitheIncome } from "../service/titheService";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
const isSalary = (item: TitheIncome) => ["salary", "salário", "salario"].includes(item.category.toLocaleLowerCase("pt-BR"));

export default function TithePage() {
  const [items, setItems] = useState<TitheIncome[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try { setItems(await titheService.list()); }
    catch { setMessage("Não foi possível carregar os recebimentos. Confira sua conexão e tente novamente."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const available = useMemo(() => items.filter(item => !item.tithe_id), [items]);
  const selectedCents = useMemo(() => available.filter(item => selected.includes(item.movement_id)).reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0), [available, selected]);
  const selectedTotal = selectedCents / 100;
  const tithe = Math.round(selectedCents / 10) / 100;
  const toggle = (id: number) => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  const generate = async () => {
    if (selected.length === 0 || busy) return;
    setBusy(true); setMessage("");
    try {
      await titheService.generate(selected);
      setSelected([]);
      await load();
      setMessage(`Despesa de dízimo criada: ${money(tithe)} via Pix. Ela já está disponível em Despesas.`);
    } catch (error) {
      setMessage(error instanceof Error ? `Não foi possível gerar o dízimo: ${error.message}` : "Não foi possível gerar o dízimo. Atualize a lista e tente novamente.");
      await load();
    } finally { setBusy(false); }
  };

  return <div className="space-y-6">
    <div><h2 className="text-xl font-bold" style={{ color: "var(--financial-trust)" }}>Dízimo</h2><p className="mt-1 text-sm text-muted-foreground">Selecione recebimentos confirmados para calcular 10% e criar uma despesa Pix.</p></div>
    {message && <p role="status" className="text-sm">{message}</p>}
    <Card><CardHeader><CardTitle>Prévia do dízimo</CardTitle></CardHeader><CardContent className="space-y-3">
      <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm"><span>Total selecionado: <strong>{money(selectedTotal)}</strong></span><span>Dízimo (10%): <strong>{money(tithe)}</strong></span><span>{selected.length} recebimento(s)</span></div>
      <Button type="button" disabled={busy || selected.length === 0 || tithe <= 0} onClick={() => void generate()}>{busy ? "Gerando..." : "Gerar dízimo"}</Button>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Recebimentos confirmados</CardTitle></CardHeader><CardContent className="space-y-3">
      {loading ? <p>Carregando recebimentos...</p> : items.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum recebimento confirmado ainda. Registre uma entrada em Movimentações para ela aparecer aqui.</p> : <>
        {available.length === 0 && <p className="text-sm text-muted-foreground">Todos os recebimentos disponíveis já foram usados em um dízimo.</p>}
        {items.map(item => <label key={item.movement_id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3" style={{ borderColor: "var(--border)", opacity: item.tithe_id ? 0.7 : 1 }}>
          <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-600" checked={selected.includes(item.movement_id)} disabled={busy || !!item.tithe_id} onChange={() => toggle(item.movement_id)} aria-label={`Selecionar ${item.description}`} />
          <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 font-semibold">{item.description}{isSalary(item) && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">Salário</span>}</span><span className="block text-sm text-muted-foreground">{date(item.effective_date)}{item.source_month ? ` · referência ${item.source_month.slice(0, 7)}` : ""}{item.tithe_id ? ` · Dízimo gerado: ${money(Number(item.tithe_amount))}` : ""}</span></span>
          <strong className="whitespace-nowrap">{money(Number(item.amount))}</strong>
        </label>)}
      </>}
    </CardContent></Card>
  </div>;
}
