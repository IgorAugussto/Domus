import { useCallback, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { Input } from "@/components/ui/Input";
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
return <View className="gap-3 py-3"><Text className="text-sm text-slate-600 dark:text-slate-300">{description}</Text>{([["Data inicial (AAAA-MM-DD)",f.from,f.setFrom],["Data final (AAAA-MM-DD)",f.to,f.setTo],["Valor mínimo",f.min,f.setMin],["Valor máximo",f.max,f.setMax]] as const).map(([label,value,set],i)=><View key={label}><Text className="text-sm text-slate-900 dark:text-white">{label}</Text><Input accessibilityLabel={label} value={value} onChangeText={v=>{set(v);onChange?.();}} keyboardType={i<2?"numbers-and-punctuation":"decimal-pad"} placeholder={i<2?"AAAA-MM-DD":"0,00"}/></View>)}{!!f.error&&<Text accessibilityRole="alert" className="text-red-600">{f.error}</Text>}{f.active&&<Pressable onPress={()=>{f.clear();onChange?.();}}><Text className="text-blue-600">Limpar datas e valores</Text></Pressable>}</View>;
}
