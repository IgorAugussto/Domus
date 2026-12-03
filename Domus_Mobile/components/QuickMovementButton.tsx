import { useRef, useState } from "react";
import { cashMovementService, newRequestKey, type CashKind } from "@/services/cashMovementService";
import { financialAccountService, type FinancialAccount } from "@/services/financialAccountService";
import { cardStatementService } from "@/services/cardStatementService";
import { supabase } from "@/lib/supabase";
import { useRouter } from "expo-router";
import { Modal, View, Text, Pressable, ScrollView } from "react-native";
import { Select } from "@/components/ui/Select";
export function QuickMovementButton({kind, sourceId, month, total, description, onSaved}: {kind:CashKind;sourceId:number;month:string;total:number;description:string;onSaved:()=>void|Promise<void>}) {
 const router=useRouter();

  const [open, setOpen] = useState(false);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const registered = useRef(0);
  const requestKey = useRef(newRequestKey());
  const lock = useRef(false);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit" }).format(new Date());
  const begin = async () => {
    setOpen(true); setAmount(null); setError(""); requestKey.current = newRequestKey();
    try {
      const [list, received] = await Promise.all([financialAccountService.list(), cashMovementService.sourceTotal(kind, sourceId, month)]);
      let expected = total;
      if (kind === "income") expected = Number(await cashMovementService.incomeExpected(sourceId,month));
      if (kind === "statement") {
        const items = await cardStatementService.preview(sourceId,month);
        const { data, error } = await supabase.from("credit_card_statements").select("bank_total").eq("credit_card_id",sourceId).eq("statement_month",`${month}-01`).maybeSingle();
        if (error) throw error;
        expected = data?.bank_total != null ? Number(data.bank_total) : items.reduce((sum,item)=>sum+Math.round(item.value*100),0)/100;
      }
      if (!Number.isFinite(expected) || !Number.isFinite(Number(received))) throw new Error("Valor inválido.");
      registered.current = Math.round(Number(received)*100);
      setAccounts(list); setAccount(list.length === 1 ? String(list[0].account_id) : "");
      setAmount((Math.max(0,Math.round(expected*100)-Math.round(Number(received)*100))/100).toFixed(2));
    } catch { setError("Não foi possível conferir os valores. Feche e tente novamente."); }
  };
  const confirm = async () => {
    if (lock.current || !account || amount === null || Number(amount)<=0) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const current = await cashMovementService.sourceTotal(kind,sourceId,month);
      if (Math.round(Number(current)*100) !== registered.current) throw new Error("O total registrado mudou. Reabra a confirmação.");
      await cashMovementService.record({accountId:Number(account),kind,sourceId,month,date,amount,requestKey:requestKey.current,note:""});
      setAmount("0.00");
      await onSaved(); setOpen(false);
    } catch { setError("Não foi possível concluir. Confira o histórico em Movimentações antes de tentar novamente."); }
    finally { lock.current=false; setBusy(false); }
  };

 const adjust=()=>{setOpen(false);router.push({pathname:"./cash-movements",params:{kind,source:String(sourceId),month,date,account,amount:amount??""}});};
 return <><Pressable accessibilityRole="button" accessibilityLabel={kind==="income"?"Confirmar recebimento":"Confirmar pagamento"} onPress={()=>void begin()}><Text>✅</Text></Pressable><Modal visible={open} transparent animationType="fade" onRequestClose={()=>{if(!busy)setOpen(false);}}><View className="flex-1 justify-center bg-black/60 p-4"><ScrollView className="max-h-[85%] rounded-xl bg-white dark:bg-slate-900 p-5"><Text className="text-lg font-bold text-slate-900 dark:text-white">Deseja registrar {kind==="income"?"a entrada":"a saída"} com estas informações?</Text><Text className="mt-3 text-slate-900 dark:text-white">{description}</Text><Text className="mt-3 text-slate-900 dark:text-white">Data: {date.split("-").reverse().join("/")} · Referência: {month.split("-").reverse().join("/")}</Text><Text className="mt-3 text-slate-900 dark:text-white">Valor restante: {amount===null?"Consultando…":Number(amount).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</Text><Text className="mt-3 text-slate-900 dark:text-white">Conta</Text><Select value={account} onValueChange={setAccount} options={accounts.map(a=>({value:String(a.account_id),label:`${a.name} · ${a.holder_name}`}))} placeholder="Selecione a conta" />{amount==="0.00"&&<Text className="text-slate-900 dark:text-white">Nenhum valor pendente. Confira o histórico em Movimentações.</Text>}{!!error&&<Text accessibilityRole="alert" className="text-red-600">{error}</Text>}<Pressable disabled={busy||amount===null||Number(amount)<=0||!account||!!error} onPress={()=>void confirm()} className="my-3 rounded bg-emerald-700 p-3 disabled:opacity-40"><Text className="text-white">{busy?"Registrando…":"Sim, registrar"}</Text></Pressable><Pressable disabled={busy} onPress={adjust} className="py-3"><Text className="text-blue-600">Não, ajustar em Movimentações</Text></Pressable><Pressable disabled={busy} onPress={()=>setOpen(false)} className="py-3"><Text className="text-slate-900 dark:text-white">Cancelar</Text></Pressable></ScrollView></View></Modal></>;
}
