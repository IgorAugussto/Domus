const {test}=require('node:test');
const assert=require('node:assert/strict');
const {snapshotFromRpc}=require(process.env.DOMUS_FINANCIAL_TEST_MODULE);
const {buildCashForecast,summarizeCashForecast}=require(process.env.DOMUS_FORECAST_TEST_MODULE);
const sample=()=>snapshotFromRpc({version:1,referenceDate:'2026-12-03',capturedAt:'2026-12-03T12:00:00Z',accounts:[{id:'a',name:'Conta',holder:'Pessoa',balance:'1000.00',confirmedAt:'2026-12-03T12:00:00Z'}],incomes:[{id:'i',value:'2000.00',startDate:'2026-12-14',endDate:null,recurring:true,frequency:'Monthly'}],expenses:[],incomeOverrides:[],cards:[],statements:[],movements:[],investments:[],legacyPaymentStatuses:[]});
test('resume seis meses, inclui meses sem eventos e conserva o saldo entre meses e anos',()=>{
 const forecast=buildCashForecast(sample());
 const months=summarizeCashForecast(forecast.withIncome,'2026-12-03',forecast.endDate);
 assert.equal(months.length,6);assert.equal(months[0].month,'2026-12');assert.equal(months[5].month,'2027-05');
 assert.equal(months[0].closing,300000);assert.equal(months[1].opening,300000);
 assert.equal(months[5].closing,forecast.withIncome.projectedBalance);
 const noIncome=summarizeCashForecast(forecast.withoutIncome,'2026-12-03',forecast.endDate);
 assert.ok(noIncome.every(row=>row.closing===100000&&row.income===0));
});
test('separa orçamento adicional de compromissos e antecipa o gasto sem duplicar saídas',()=>{
 const forecast=buildCashForecast(sample(),undefined,{currentMonth:30000,futureMonth:50000});
 const months=summarizeCashForecast(forecast.withIncome,'2026-12-03',forecast.endDate);
 assert.equal(months[0].budget,30000);assert.equal(months[0].commitments,0);assert.equal(months[0].closing,270000);
 assert.ok(months.slice(1).every(row=>row.budget===50000));
 assert.equal(forecast.withIncome.minimumBalance,70000);assert.equal(forecast.withIncome.minimumDate,'2026-12-03');
 assert.equal(forecast.withIncome.projectedBalance,1020000);
 assert.equal(forecast.withoutIncome.projectedBalance,-180000);
 assert.equal(months[5].closing,forecast.withIncome.projectedBalance);
 assert.equal(sample().sources.expenses.length,0);
});
test('orçamento segue o cenário de estresse e rejeita valores inválidos',()=>{
 const snapshot=sample();
 const normal=buildCashForecast(snapshot,undefined,{currentMonth:30000,futureMonth:50000});
 const stress=buildCashForecast(snapshot,{incomeReductionPercent:0,expenseIncreasePercent:10},{currentMonth:30000,futureMonth:50000});
 assert.equal(stress.withIncome.projectedBalance,normal.withIncome.projectedBalance-28000);
 assert.throws(()=>buildCashForecast(snapshot,undefined,{currentMonth:-1,futureMonth:0}),/Orçamento inválido/);
});
