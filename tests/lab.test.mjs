import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze,inspect,newQuestions,candidates} from '../src/lab-analysis.js';
function sample(seed) {
  return Array.from({length:320},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return 1+Math.floor(seed*355/4294967296);
  }).join(', ');
}
test('standalone lab rejects prompts, code, malformed samples and reused output',()=>{
  const questions=newQuestions();
  assert.equal(candidates,23);assert.equal(questions.length,3);
  assert.equal(new Set(questions.map(q=>q.expected_count)).size,3);
  const nums=sample(11);
  assert.equal(inspect(nums,320).size,320);
  assert.equal(inspect('secret '+nums,320).error,'format');
  assert.equal(inspect('0,356,'+nums,320).error,'range');
  assert.equal(inspect('1,2,3',320).error,'few');
  assert.equal(inspect(Array.from({length:320},(_,i)=>i+1).join(','),320).error,'pattern');
  assert.throws(()=>analyze([nums,nums,sample(17)],questions),/duplicate/);
});
test('pinned offline model returns finite weights and can decline synthetic noise',()=>{
  const x=analyze([sample(1),sample(4),sample(9)],newQuestions());
  assert.equal(x.accepted,null);
  assert.ok(x.unknown>0 && x.unknown<=1);
  assert.ok(x.rows.every(r=>r.id&&Number.isFinite(r.weight)));assert.deepEqual(x.counts,[320,320,320]);
  assert.equal(JSON.stringify(x).includes(sample(1).slice(0,20)),false);
});
