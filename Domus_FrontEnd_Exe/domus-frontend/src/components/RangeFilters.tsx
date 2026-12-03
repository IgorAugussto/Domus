import { useCallback, useState } from "react";
import { Input } from "../ui-components/input";
export function useRangeFilters(){
  const [from,setFrom]=useState(""); const [to,setTo]=useState("");
  const [min,setMin]=useState(""); const [max,setMax]=useState("");
  const parse=(s:string)=>{const v=s.trim().replace(/\s/g,"");return v.includes(",")?Number(v.replace(/\./g,"").replace(",",".")):Number(v);};
  const validDate=(s:string)=>!s || /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s+"T12:00:00Z")) && new Date(s+"T12:00:00Z").toISOString().slice(0,10)===s;
  const error=!validDate(from)||!validDate(to)?"Informe datas válidas no formato AAAA-MM-DD.":from&&to&&from>to?"A data inicial deve ser anterior à final.":(min&&( !Number.isFinite(parse(min))||parse(min)<0))||(max&&(!Number.isFinite(parse(max))||parse(max)<0))?"Informe valores positivos válidos.":min&&max&&parse(min)>parse(max)?"O valor mínimo deve ser menor ou igual ao máximo.":"";
  const matches=useCallback((date:string,value:number)=>!error&&(!from||date.slice(0,10)>=from)&&(!to||date.slice(0,10)<=to)&&(!min||Math.round(value*100)>=Math.round(parse(min)*100))&&(!max||Math.round(value*100)<=Math.round(parse(max)*100)),[from,to,min,max,error]);
  return {from,to,min,max,setFrom,setTo,setMin,setMax,error,matches,active:!!(from||to||min||max),clear:()=>{setFrom("");setTo("");setMin("");setMax("");}};
}
type Filters=ReturnType<typeof useRangeFilters>;
export function RangeFilters({filters:f,onChange,description="Filtrar pela data inicial e pelo valor cadastrado (R$)."}: {filters:Filters;onChange?:()=>void;description?:string}) {
return <div className="space-y-2 py-3"><p className="text-sm text-muted-foreground">{description}</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{([["Data inicial",f.from,f.setFrom],["Data final",f.to,f.setTo],["Valor mínimo",f.min,f.setMin],["Valor máximo",f.max,f.setMax]] as const).map(([label,value,set],i)=><label key={label} className="text-sm">{label}<Input aria-label={label} type={i<2?"date":"text"} inputMode={i<2?undefined:"decimal"} value={value} onChange={e=>{set(e.target.value);onChange?.();}} placeholder={i<2?undefined:"0,00"}/></label>)}</div>{f.error&&<p role="alert">{f.error}</p>}{f.active&&<button type="button" className="text-sm underline" onClick={()=>{f.clear();onChange?.();}}>Limpar datas e valores</button>}</div>;
}
