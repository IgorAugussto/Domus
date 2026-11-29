const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseCentavos: money } = require(process.env.DOMUS_FINANCIAL_TEST_MODULE);
const { projectCashFlow } = require(process.env.DOMUS_CASHFLOW_TEST_MODULE);
const complete = items => ({ status: 'complete', items });
const account = (id, balance) => ({ id, name: id, holder: id, balance: money(balance), confirmedAt: '2026-11-01T12:00:00Z' });
const item = (id, kind, sourceId, amount, date, accountId = 'a') => ({ id, kind, sourceId, sourceMonth: '2026-11-01', amount: money(amount), date, accountId });
const defaults = () => ({ referenceDate:'2026-11-01', endDate:'2026-11-30', accounts:complete([account('a','900.00')]), planned:complete([]), actualMovements:complete([]), includeExpectedIncome:true });

test('saldo inicial inclui movimentos reais; parcial da fatura abate somente o restante', () => {
  const input = defaults();
  input.accounts = complete([account('a','2750.00')]);
  input.planned = complete([item('f','statement_due','c','200.00','2026-11-14'), item('s','income_expected','i','2000.00','2026-11-10')]);
  input.actualMovements = complete([
    { id:'1',kind:'income_received',accountId:'a',amount:money('2000.00'),date:'2026-11-01',sourceId:'i',sourceMonth:'2026-11-01' },
    { id:'2',kind:'statement_paid',accountId:'a',amount:money('150.00'),date:'2026-11-01',sourceId:'c',sourceMonth:'2026-11-01' }
  ]);
  const result = projectCashFlow(input);
  assert.equal(result.initialBalance,275000);
  assert.equal(result.projectedBalance,270000);
  assert.equal(result.entries[0].remaining,5000);
});

test('estorno devolve a obrigação à projeção e não repete débito já refletido no saldo', () => {
  const input = defaults();
  input.planned = complete([item('f','statement_due','c','200.00','2026-11-14')]);
  input.actualMovements = complete([
    { id:'2',kind:'statement_paid',accountId:'a',amount:money('150.00'),date:'2026-11-01',sourceId:'c',sourceMonth:'2026-11-01' },
    { id:'3',kind:'reversal',accountId:'a',signedAmount:money('150.00'),date:'2026-11-01',reversalOf:'2' }
  ]);
  const result=projectCashFlow(input);
  assert.equal(result.projectedBalance,70000);
  assert.equal(result.entries[0].remaining,20000);
});

test('duas contas, parcelas, salários previstos e cenário sem rendas futuras', () => {
  const input=defaults();
  input.accounts=complete([account('a','900.00'),account('b','100.00')]);
  input.planned=complete([item('1','expense_due','p','100.00','2026-11-03','a'), item('2','income_expected','s','2000.00','2026-11-10','b'), item('3','statement_due','c','200.00','2026-11-14','a')]);
  let result=projectCashFlow(input);
  assert.equal(result.projectedBalance,270000); assert.equal(result.minimumBalance,90000);
  assert.equal(result.byAccount[0].projectedBalance,60000); assert.equal(result.byAccount[1].projectedBalance,210000);
  result=projectCashFlow({...input,includeExpectedIncome:false}); assert.equal(result.projectedBalance,70000);
});

test('mesmo dia registra menor saldo com saídas antes das entradas', () => {
  const input=defaults(); input.accounts=complete([account('a','100.00')]);
  input.planned=complete([item('a','income_expected','i','200.00','2026-11-10'),item('b','expense_due','p','150.00','2026-11-10')]);
  const result=projectCashFlow(input);
  assert.equal(result.minimumBalance,-5000); assert.equal(result.projectedBalance,15000); assert.equal(result.minimumDate,'2026-11-10');
});

test('pendências sem data ou conta e atrasos são expostas sem inventar detalhes', () => {
  const input=defaults(); input.referenceDate='2026-11-05';
  input.planned=complete([item('1','expense_due','x','100.00',null),item('2','expense_due','y','50.00','2026-11-02'),item('3','expense_due','z','10.00','2026-11-10',null)]);
  const result=projectCashFlow(input);
  assert.equal(result.status,'partial'); assert.equal(result.projectedBalance,89000); assert.equal(result.byAccount[0].projectedBalance,90000); assert.equal(result.warnings.length,3);
  assert.equal(projectCashFlow({...input,accounts:{status:'unavailable',reason:'erro'}}),null);
  assert.equal(projectCashFlow({...input,accounts:complete([])}),null);
});

test('bloqueia duplicação, estorno inválido, datas inexistentes e extrapolação', () => {
  const input=defaults(); const value=item('a','expense_due','p','1.00','2026-11-10');
  assert.throws(()=>projectCashFlow({...input,planned:complete([value,{...value,id:'b'}])}),/duplicada/);
  assert.throws(()=>projectCashFlow({...input,referenceDate:'2026-02-29'}),/inválido/);
  assert.throws(()=>projectCashFlow({...input,actualMovements:complete([{id:'r',kind:'reversal',accountId:'a',signedAmount:money('1.00'),date:'2026-11-01',reversalOf:'ausente'}])}),/Estorno/);
});

test('dados parciais não são apresentados como projeção completa', () => {
  const input=defaults();
  input.planned={status:'partial',items:[],reason:'Faltam faturas.'};
  const result=projectCashFlow(input);
  assert.equal(result.status,'partial');
  assert.deepEqual(result.warnings,['Faltam faturas.']);
});

test('cenário de estresse altera somente saldos pendentes, não movimentações efetivas', () => {
  const input=defaults();
  input.planned=complete([item('i','income_expected','salario','200.00','2026-11-10'),item('e','expense_due','conta','100.00','2026-11-12')]);
  input.actualMovements=complete([
    {id:'i1',kind:'income_received',accountId:'a',amount:money('100.00'),date:'2026-11-01',sourceId:'salario',sourceMonth:'2026-11-01'},
    {id:'e1',kind:'expense_paid',accountId:'a',amount:money('40.00'),date:'2026-11-01',sourceId:'conta',sourceMonth:'2026-11-01'}
  ]);
  const result=projectCashFlow({...input,stress:{incomeReductionPercent:50,expenseIncreasePercent:50}});
  assert.equal(result.initialBalance,90000);
  assert.deepEqual(result.entries.map(x=>x.remaining),[5000,9000]);
  assert.equal(result.projectedBalance,86000);
  assert.throws(()=>projectCashFlow({...input,stress:{incomeReductionPercent:101,expenseIncreasePercent:0}}),/Percentual/);
});
