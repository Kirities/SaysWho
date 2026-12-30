import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clean,result,receipt,canonical,display,model} from '../src/model.js';
import {translator} from '../src/i18n.js';
import {Ledger} from '../src/ledger.js';

const a='gpt-6.3-astra-wm',b='gpt-6',c='gpt-6.2-sol';
const row=(changes={})=>clean({key:'t1',requested:a,mode:'sse',phase:'complete',...changes});
const list=[
  ['same',{resolved:[a]}],['same',{resolved:['GPT-6-3-astra-wm']}],
  ['different',{resolved:[b],label:a,server:[a]}],
  ['different',{resolved:[b],server:[b],header:[a]}],
  ['variant',{resolved:['gpt-6.3-astra']}],
  ['conflict',{resolved:[b,a]}],['conflict',{server:[b,a]}],
  ['unconfirmed',{server:[a],label:a}],['labelDiff',{label:b}],
  ['createdOnly',{created:b}],['same',{created:b,completed:[a]}],
  ['different',{completed:[b]}],['conflict',{resolved:[a],completed:[b]}],
  ['variant',{completed:['gpt-6.3-astra-2026-11-01']}],
  ['savedDiff',{mode:'saved',requested:'',savedDefault:a,resolved:[b]}],
  ['savedRoute',{mode:'saved',requested:'',savedDefault:'auto',resolved:[b]}],
  ['savedLabel',{mode:'saved',requested:'',label:b}],
  ['mixed',{resolved:[a],server:[b]}],['unknown',{}],
  ['serverDiff',{server:[b],label:a}],['headerDiff',{header:[b]}],
  ['headerOnly',{header:[a]}],['conflict',{server:[a],header:[b]}],
  ['label',{phase:'label',mode:'page',label:a,requested:''}],
  ['auto',{requested:'auto',resolved:[b]}],['auto',{requested:'default',server:[b]}],
  ['auto',{resolved:['gpt-6-auto-thinking']}],['auto',{automatic:true,resolved:[b]}],
  ['noRequest',{requested:'',resolved:[b]}],['task',{task:true,resolved:[b]}],
  ['running',{phase:'running',label:a}],['liveDiff',{phase:'running',resolved:[b]}],
  ['handoff',{phase:'handoff'}],['partial',{incomplete:true,resolved:[b]}],
  ...['cancelled','failed','timeout','partial'].map(phase=>[phase,{phase,resolved:[b]}])
];
for (const [i,[expected,changes]] of list.entries()) test('evidence #'+i+' '+expected,()=>{
  const outcome=result(row(changes));assert.equal(outcome.code,expected);
  assert.equal(outcome.alert,expected==='different');
  for (const lang of ['zh','en']) {
    const t=translator(lang);
    assert.notEqual(t(expected),expected);
    assert.notEqual(t(expected,true),expected);
  }
});
test('unknown fields never enter copies',()=>{
  const r=row({label:'<script>BAD</script>',resolved:[a,{},a,123,'secret prompt'],server:['sk-private'],extra:'PRIVATE',effort:'private'});
  assert.equal(r.label,'');assert.deepEqual(r.resolved,[a]);
  const copy=receipt({...r,secret:'SECRET',cid:'private',message:'PRIVATE'});
  assert.doesNotMatch(JSON.stringify(copy),/private|SECRET|script|"t1"/i);
  assert.equal(copy.model,a);assert.equal(copy.thinking_effort,null);
  assert.equal(clean({key:'in valid',mode:'ws',phase:'complete'}),null);
  assert.equal(clean(null),null);
  for(const poison of ['data:','null','token','abcd','GPT-6\n//','<html>','user@example.org','gpt-'+'x'.repeat(90)])assert.equal(model(poison),'');
});
test('formatting does not collapse different versions',()=>{
  assert.equal(canonical('gpt-6-3-astra'),'gpt-6.3-astra');
  assert.notEqual(canonical('gpt-6.3-astra'),canonical('gpt-6-astra'));
  assert.equal(display('gpt-6.3-astra-wm'),'GPT‑6.3 Astra · Work');
  assert.equal(display('gpt-6'),'GPT‑6');
  assert.equal(result(null).code,'waiting');
});
test('ledger promotes first requests and isolates navigation, late turns and duplicate endings',()=>{
  const ledger=new Ledger('/');
  const packet=(key,phase,cid='')=>({record:row({key,phase}),cid});
  ledger.update(packet('one','running'));ledger.update(packet('one','running','alpha'));
  assert.equal(ledger.rows().length,1);
  ledger.switch('/c/alpha');assert.equal(ledger.current().key,'one');
  ledger.switch('/c/beta');assert.equal(ledger.current(),null);
  ledger.update(packet('two','running','beta'));
  assert.equal(ledger.update(packet('one','complete','alpha')),null);
  assert.equal(ledger.current().key,'two');
  ledger.update(packet('two','complete','beta'));
  assert.equal(ledger.update(packet('two','complete','beta')),null);
  ledger.switch('/g/profile/c/alpha');assert.equal(ledger.current().key,'one');
  ledger.switch('/');assert.equal(ledger.current(),null);
});
test('cleared entries never reappear on stream continuation',()=>{
  const ledger=new Ledger('/c/a');
  ledger.update({record:row({phase:'running'}),cid:'a'});
  ledger.clear();ledger.update({record:row(),cid:'a'});assert.equal(ledger.current(),null);
  ledger.pageLabel(a);assert.equal(ledger.current().mode,'page');
  for(let i=0;i<43;i++)ledger.update({record:row({key:'e'+i}),cid:'a'});
  assert.equal(ledger.rows().length,36);
  assert.equal(ledger.current().key,'e42');
});
