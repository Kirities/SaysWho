import {analyzeGlobalOutputs, parseNumbers} from '../vendor/modeltrace/fingerprint-core.js';
import {generateChallenges} from '../vendor/modeltrace/challenge-browser.js';
import bank from '../vendor/modeltrace/unified_bank.json' with {type:'json'};

export const bankDate=bank.built_at.slice(0,10), candidates=bank.models.length;
export const newQuestions=()=>generateChallenges(3);
export function inspect(text,count) {
  if (!text || text.trim().length===0)return {size:0,error:'empty'};
  if (text.length>13000)return {size:0,error:'long'};
  // The separate lab accepts only a deliberately pasted integer list, never a transcript.
  const s=text.trim().replace(/^\x60\x60\x60(?:text)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'');
  if(/[^\d\s,;，；、，|[\]（）()。]/u.test(s))return {size:0,error:'format'};
  const numbers=parseNumbers(s);
  if ((s.match(/\d+/g)||[]).length!==numbers.length)return {size:numbers.length,error:'range'};
  if(numbers.length<Math.max(80,Math.ceil(count*.55)))return {size:numbers.length,error:'few'};
  if(numbers.length>Math.ceil(count*1.45))return {size:numbers.length,error:'long'};
  if(new Set(numbers).size<30)return {size:numbers.length,error:'pattern'};
  let linear=0;
  for(let i=2;i<numbers.length;i++)if(numbers[i]-numbers[i-1]===numbers[i-1]-numbers[i-2])linear++;
  if(linear>numbers.length*.4)return {size:numbers.length,error:'pattern'};
  for(let n=1;n<=Math.floor(numbers.length/2);n++){
    if(numbers.slice(n).every((x,i)=>x===numbers[i]))return {size:numbers.length,error:'pattern'};
  }
  return {size:numbers.length,error:'',normalized:numbers.join(',')};
}
export function analyze(texts,questions) {
  if(texts.length!==3||questions.length!==3)throw new Error('missing');
  const input=texts.map((text,i)=>{
    const expected_count=questions[i].expected_count;
    const item=inspect(text,expected_count);
    if(item.error)throw new Error(item.error);
    return {text:item.normalized,expected_count};
  });
  if (new Set(input.map(x=>x.text)).size!==3) throw new Error('duplicate');
  const out=analyzeGlobalOutputs(input,bank);
  const rows=out.results.slice(0,3).map(row=>({id:row.model,weight:row.probability}));
  if([...rows.map(row=>row.weight),out.unknown_probability].some(v=>!Number.isFinite(v)||v<0||v>1))throw new Error('invalid');
  return {accepted:out.accepted_model || null,rows, unknown:out.unknown_probability,
    counts:out.diagnostics.map(d=>d.parsed_numbers),reference:bankDate};
}
