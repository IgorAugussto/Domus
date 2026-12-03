const { test } = require('node:test');
const assert = require('node:assert/strict');
const { snapshotFromRpc } = require(process.env.DOMUS_FINANCIAL_TEST_MODULE);
const { plannedFromSnapshot } = require(process.env.DOMUS_PLANNED_TEST_MODULE);
const { buildCashForecast } = require(process.env.DOMUS_FORECAST_TEST_MODULE);
const raw = () => ({version:1,referenceDate:'2028-01-01',capturedAt:'2028-01-01T12:00:00Z',accounts:[],incomes:[],incomeOverrides:[],expenses:[],cards:[],statements:[],movements:[],legacyPaymentStatuses:[],investments:[]});

test('prevê salário apenas nos meses ativos, com ajuste e data de mês curto', () => {
 const data=raw(); data.incomes=[{id:'1',value:'2000.00',startDate:'2028-01-31',endDate:'2028-03-31',frequency:'Monthly',recurring:true}];
 data.incomeOverrides=[{incomeId:'1',month:'2028-02-01',value:'2100.00'}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2028-04-30');
 assert.equal(result.status,'partial'); assert.equal(result.items.length,3);
 assert.deepEqual(result.items.map(x=>[x.date,x.amount]),[['2028-01-31',200000],['2028-02-29',210000],['2028-03-31',200000]]);
 assert.ok(result.reason.includes('conta de recebimento'));
});

test('distribui centavos e conserva frequência anual; avisa quando não há cartão identificado', () => {
 const data=raw();
 data.expenses=[
 {id:'1',value:'33.34',installmentTotal:'100.00',startDate:'2028-01-31',durationInMonths:3,frequency:'Monthly',paymentType:'Boleto',plannedAccountId:'1'},
 {id:'2',value:'10.00',installmentTotal:null,startDate:'2028-02-29',durationInMonths:24,frequency:'Annually',paymentType:'Pix',plannedAccountId:null},
 {id:'3',value:'200.00',installmentTotal:null,startDate:'2028-01-01',durationInMonths:6,frequency:'Monthly',paymentType:'Cartão de Crédito',plannedAccountId:null}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2029-02-28');
 const parcels=result.items.filter(x=>x.sourceId==='1'); assert.deepEqual(parcels.map(x=>x.amount),[3334,3333,3333]);
 const annual=result.items.filter(x=>x.sourceId==='2'); assert.deepEqual(annual.map(x=>x.date),['2028-02-29','2029-02-28']);
 assert.ok(result.reason.includes('dados ou fechamento incompletos')); assert.ok(!result.items.some(x=>x.sourceId==='3'));
});

test('agrupa parcelas em faturas sem debitar a compra; compra no fechamento inicia o ciclo do mês', () => {
 const data=raw(); data.referenceDate='2028-01-01';
 data.cards=[{id:'c',closingDay:7,dueDay:14}];
 data.expenses=[{id:'p',value:'200.00',installmentTotal:'1200.00',startDate:'2028-01-07',durationInMonths:6,frequency:'Monthly',paymentType:'Cartão de Crédito',plannedAccountId:null,cardId:'c',purchaseAt:null}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2028-08-31');
 const statements=result.items.filter(x=>x.kind==='statement_due');
 assert.equal(statements.length,6);
 assert.deepEqual(statements.map(x=>[x.sourceMonth,x.date,x.amount]),['02','03','04','05','06','07'].map(m=>[`2028-${m}-01`,`2028-${m}-14`,20000]));
 assert.ok(statements.every(x=>x.accountId===null));
});

test('usa a fatura informada pelo banco e explica divergência', () => {
 const data=raw(); data.cards=[{id:'c',closingDay:20,dueDay:5}];
 data.expenses=[{id:'p',value:'200.00',installmentTotal:null,startDate:'2028-01-20',durationInMonths:1,frequency:'One-time',paymentType:'Cartão de Crédito',plannedAccountId:null,cardId:'c',purchaseAt:null}];
 data.statements=[{id:'s',cardId:'c',month:'2028-03-01',bankTotal:'250.00',calculatedTotal:'200.00',reconciliationStatus:'needs_review',paymentStatus:'pending'}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2028-03-31');
 assert.deepEqual(result.items.map(x=>[x.date,x.amount]),[['2028-03-05',25000]]); assert.ok(result.reason.includes('diferença'));
});

test('pagamento parcial de fatura é abatido uma vez do que falta pagar', () => {
 const data=raw();
 data.accounts=[{id:'a',name:'Conta',holder:'Pessoa',balance:'900.00',confirmedAt:'2028-01-01T12:00:00Z'}];
 data.cards=[{id:'c',closingDay:7,dueDay:14}];
 data.expenses=[{id:'p',value:'200.00',installmentTotal:null,startDate:'2027-12-20',durationInMonths:1,frequency:'One-time',paymentType:'Cartão de Crédito',plannedAccountId:null,cardId:'c',purchaseAt:null}];
 data.movements=[{id:'m',accountId:'a',kind:'statement',amount:'150.00',signedAmount:'-150.00',date:'2028-01-01',month:'2028-01-01',incomeId:null,expenseId:null,cardId:'c',reversalOf:null}];
 const result=buildCashForecast(snapshotFromRpc(data));
 assert.equal(result.withoutIncome.projectedBalance,85000);
 assert.equal(result.withoutIncome.entries[0].remaining,5000);
});

test('não inventa informações para frequência desconhecida', () => {
 const data=raw(); data.incomes=[{id:'1',value:'2000.00',startDate:'2028-01-01',endDate:null,frequency:'Weekly',recurring:true}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2028-03-31');
 assert.equal(result.items.length,0); assert.ok(result.reason.includes('não suportada'));
});
