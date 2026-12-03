import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import dayjs from "dayjs";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useTheme } from "@/hooks/use-theme";
import { titheService, type TitheIncome } from "@/services/titheService";

const money = (value:number) => value.toLocaleString("pt-BR", { style:"currency", currency:"BRL" });
const isSalary = (item:TitheIncome) => ["salary", "salário", "salario"].includes(item.category.toLocaleLowerCase("pt-BR"));

export default function TitheScreen() {
  const { theme } = useTheme();
  const [items, setItems] = useState<TitheIncome[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => { try { setItems(await titheService.list()); } catch { setMessage("Não foi possível carregar os recebimentos. Confira sua conexão."); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const available = useMemo(() => items.filter(item => !item.tithe_id), [items]);
  const selectedCents = useMemo(() => available.filter(item => selected.includes(item.movement_id)).reduce((sum,item) => sum + Math.round(Number(item.amount) * 100),0),[available,selected]);
  const selectedTotal = selectedCents / 100;
  const tithe = Math.round(selectedCents / 10) / 100;
  const toggle = (id:number) => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current,id]);
  const generate = async () => {
    if (!selected.length || busy) return;
    setBusy(true); setMessage("");
    try { await titheService.generate(selected); setSelected([]); await load(); setMessage(`Despesa de dízimo criada: ${money(tithe)} via Pix. Ela já está disponível em Despesas.`); }
    catch (error) { setMessage(error instanceof Error ? `Não foi possível gerar o dízimo: ${error.message}` : "Não foi possível gerar o dízimo. Atualize a lista e tente novamente."); await load(); }
    finally { setBusy(false); }
  };
  const border = theme === "dark" ? "#334155" : "#e2e8f0";
  const muted = theme === "dark" ? "#94a3b8" : "#64748b";
  return <ScrollView className="flex-1 bg-white dark:bg-slate-900" contentContainerClassName="gap-4 p-4 pb-28">
    <ScreenHeader title="Dízimo" subtitle="Calcule 10% dos recebimentos confirmados" icon="heart" color="#10b981" backgroundClassName="bg-financial-incomeLight dark:bg-financial-incomeLightDark" />
    {!!message && <Text accessibilityRole="alert" className="text-sm text-slate-700 dark:text-slate-200">{message}</Text>}
    <Card><CardHeader><CardTitle>Prévia do dízimo</CardTitle></CardHeader><CardContent className="gap-3"><View className="gap-1"><Text className="text-sm text-slate-600 dark:text-slate-300">Total selecionado: <Text className="font-bold text-slate-900 dark:text-white">{money(selectedTotal)}</Text></Text><Text className="text-sm text-slate-600 dark:text-slate-300">Dízimo (10%): <Text className="font-bold text-slate-900 dark:text-white">{money(tithe)}</Text></Text><Text className="text-xs text-slate-500 dark:text-slate-400">{selected.length} recebimento(s)</Text></View><Button disabled={busy || selected.length === 0 || tithe <= 0} onPress={() => void generate()}>{busy ? "Gerando..." : "Gerar dízimo"}</Button></CardContent></Card>
    <Card><CardHeader><CardTitle>Recebimentos confirmados</CardTitle></CardHeader><CardContent className="gap-3">
      {loading ? <Text className="text-sm text-slate-500">Carregando recebimentos...</Text> : items.length === 0 ? <Text className="text-sm text-slate-500 dark:text-slate-400">Nenhum recebimento confirmado ainda. Registre uma entrada em Movimentações para ela aparecer aqui.</Text> : <>
        {available.length === 0 && <Text className="text-sm text-slate-500 dark:text-slate-400">Todos os recebimentos disponíveis já foram usados em um dízimo.</Text>}
        {items.map(item => { const checked = selected.includes(item.movement_id); const processed = !!item.tithe_id; return <Pressable key={item.movement_id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: processed || busy }} disabled={processed || busy} onPress={() => toggle(item.movement_id)} className="flex-row items-start gap-3 rounded-xl border p-3" style={{ borderColor: border, opacity: processed ? 0.7 : 1 }}>
          <View className={`mt-0.5 h-5 w-5 items-center justify-center rounded border ${checked ? "border-emerald-600 bg-emerald-600" : "border-slate-400"}`}><Ionicons name="checkmark" size={14} color={checked ? "white" : "transparent"} /></View>
          <View className="min-w-0 flex-1 gap-1"><View className="flex-row flex-wrap items-center gap-2"><Text className="flex-1 font-semibold text-slate-900 dark:text-white">{item.description}</Text>{isSalary(item) && <Text className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">Salário</Text>}</View><Text className="text-xs" style={{ color: muted }}>{dayjs(item.effective_date).format("DD/MM/YYYY")}{item.source_month ? ` · referência ${item.source_month.slice(0,7)}` : ""}{processed ? ` · Dízimo gerado: ${money(Number(item.tithe_amount))}` : ""}</Text></View>
          <Text className="font-semibold text-slate-900 dark:text-white">{money(Number(item.amount))}</Text>
        </Pressable>; })}
      </>}
    </CardContent></Card>
  </ScrollView>;
}
