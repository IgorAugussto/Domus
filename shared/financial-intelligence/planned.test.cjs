const { test } = require('node:test');
const assert = require('node:assert/strict');
const { snapshotFromRpc } = require(process.env.DOMUS_FINANCIAL_TEST_MODULE);
const { plannedFromSnapshot } = require(process.env.DOMUS_PLANNED_TEST_MODULE);
const raw = () => ({version:1,referenceDate:'2028-01-01',capturedAt:'2028-01-01T12:00:00Z',accounts:[],incomes:[],incomeOverrides:[],expenses:[],cards:[],statements:[],movements:[],legacyPaymentStatuses:[],investments:[]});

test('prevê salário apenas nos meses ativos, com ajuste e data de mês curto', () => {
 const data=raw(); data.incomes=[{id:'1',value:'2000.00',startDate:'2028-01-31',endDate:'2028-03-31',frequency:'Monthly',recurring:true}];
 data.incomeOverrides=[{incomeId:'1',month:'2028-02-01',value:'2100.00'}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2028-04-30');
 assert.equal(result.status,'partial'); assert.equal(result.items.length,3);
 assert.deepEqual(result.items.map(x=>[x.date,x.amount]),[['2028-01-31',200000],['2028-02-29',210000],['2028-03-31',200000]]);
 assert.ok(result.reason.includes('conta de recebimento'));
});

test('distribui centavos e conserva frequência anual; explicita ausência de faturas', () => {
 const data=raw();
 data.expenses=[
 {id:'1',value:'33.34',installmentTotal:'100.00',startDate:'2028-01-31',durationInMonths:3,frequency:'Monthly',paymentType:'Boleto',plannedAccountId:'1'},
 {id:'2',value:'10.00',installmentTotal:null,startDate:'2028-02-29',durationInMonths:24,frequency:'Annually',paymentType:'Pix',plannedAccountId:null},
 {id:'3',value:'200.00',installmentTotal:null,startDate:'2028-01-01',durationInMonths:6,frequency:'Monthly',paymentType:'Cartão de Crédito',plannedAccountId:null}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2029-02-28');
 const parcels=result.items.filter(x=>x.sourceId==='1'); assert.deepEqual(parcels.map(x=>x.amount),[3334,3333,3333]);
 const annual=result.items.filter(x=>x.sourceId==='2'); assert.deepEqual(annual.map(x=>x.date),['2028-02-29','2029-02-28']);
 assert.ok(result.reason.includes('Faturas de cartão ainda não foram incluídas')); assert.ok(!result.items.some(x=>x.sourceId==='3'));
});

test('não inventa informações para frequência desconhecida', () => {
 const data=raw(); data.incomes=[{id:'1',value:'2000.00',startDate:'2028-01-01',endDate:null,frequency:'Weekly',recurring:true}];
 const result=plannedFromSnapshot(snapshotFromRpc(data),'2028-03-31');
 assert.equal(result.items.length,0); assert.ok(result.reason.includes('não suportada'));
});
