import { useRef, useState } from "react";
import { cashMovementService, newRequestKey, type CashKind } from "../service/cashMovementService";
import { financialAccountService, type FinancialAccount } from "../service/financialAccountService";
import { cardStatementService } from "../service/cardStatementService";
import { supabase } from "../lib/supabase";
import { useNavigate } from "react-router-dom";
export function QuickMovementButton({kind, sourceId, month, total, description, onSaved}: {kind:CashKind;sourceId:number;month:string;total:number;description:string;onSaved:()=>void|Promise<void>}) {
 const navigate=useNavigate();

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

 const adjust=()=>navigate(`/movements?${new URLSearchParams({kind,source:String(sourceId),month,date,...(account?{account}:{}),...(amount?{amount}:{})})}`);
 return <><button type="button" aria-label={kind==="income"?"Confirmar recebimento":"Confirmar pagamento"} onClick={()=>void begin()}>✅</button>{open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"><section role="dialog" aria-modal="true" aria-label="Confirmar movimentação" className="w-full max-w-lg space-y-4 rounded-xl border p-6 shadow-xl" style={{background:"var(--card)",color:"var(--card-foreground)",borderColor:"var(--border)"}}>
 <h2 className="text-lg font-bold">Deseja registrar {kind==="income"?"a entrada":"a saída"} com estas informações?</h2>
 <p>{description}</p><p>Data: {date.split("-").reverse().join("/")} · Referência: {month.split("-").reverse().join("/")}</p>
 <p>Valor restante: {amount===null?"Consultando…":Number(amount).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</p>
 <label className="block">Conta<select aria-label="Conta" disabled={busy} value={account} onChange={e=>setAccount(e.target.value)} className="mt-1 w-full rounded border p-2" style={{background:"var(--card)",color:"var(--card-foreground)"}}><option value="">Selecione a conta</option>{accounts.map(a=><option key={a.account_id} value={a.account_id}>{a.name} · {a.holder_name}</option>)}</select></label>
 {amount==="0.00" && <p>Nenhum valor pendente. Confira o histórico em Movimentações.</p>}{error && <p role="alert">{error}</p>}
 <div className="flex flex-wrap gap-3"><button type="button" disabled={busy||amount===null||Number(amount)<=0||!account||!!error} onClick={()=>void confirm()} className="rounded bg-emerald-700 px-3 py-2 text-white">{busy?"Registrando…":"Sim, registrar"}</button><button type="button" disabled={busy} onClick={adjust}>Não, ajustar em Movimentações</button><button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</button></div>
 </section></div>}</>;
}
