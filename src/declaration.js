// Restrict self-identification to a short, explicit statement, never general model mentions.
const question=/(?:什么|哪[一个种款台部]{0,2}|哪个版本的)(?:\s*(?:AI|GPT|语言|大语言))?\s*模型|模型(?:号|型号|名称|名|版本|标识|ID)?\s*(?:是|叫)?\s*(?:什么|哪个|多少)|(?:标[明注]|说明|写[上出明]?|告诉我|请[回答]|附上|注明|报告|加上|告知|回复|输出|列出).{0,24}(?:模型[名称号]|回复模型|回答模型|模型版本|模型ID)|(?:what|which)\s+(?:(?:ai|gpt|language|specific|exact|openai)\s+){0,3}model\b|(?:state|include|mention|report|give|provide|identify|specify|print|tell me|append|write).{0,40}(?:your model|the model (?:id|name|used)|reply model)|(?:回复模型|reply model|sayswho)\s*[:：]/i;
export function askedForModel(parts) {
  if (!Array.isArray(parts)) return false;
  return parts.slice(-4).some(part=>typeof part==='string' && question.test(part.slice(-680)));
}

const modelName=String.raw`(?:(?:chatgpt|gpt)[ -]?\d{1,2}(?:[.-]\d{1,2})?o?(?:[ -](?:astra|sol|terra|luna|pro|thinking|instant|codex|mini|nano|turbo)){0,2}(?:-wm)?|o[1-9]\d?(?:[ -](?:pro|mini))?|\d{1,2}\.\d{1,2}[ -](?:astra|sol|terra|luna))`;
const intro=String.raw`(?:(?:本[轮次条]|这[条次轮])?(?:回复|回答|响应|作答)?(?:由|使用的|使用|来自|生成)?(?:的)?模型(?:名|名称|型号|版本|号)?(?:为|是)?|(?:本[轮次条]|这[条次轮])?(?:回复|回答|响应)?(?:由|使用了?|是)|我(?:用的是|是|使用的是|使用的模型是)|(?:reply |response |answer |my )?model(?: name| id| used)?(?: is)?|(?:this (?:reply|response|answer) (?:was |is )?)?(?:generated|answered|written|provided) by|i(?: am|'m|’m| am using| am running on| used)|sayswho)`;
const direct=String.raw`(?:(?:本[次轮条]|这[次轮条])?(?:的)?(?:回答|回复|响应|作答)?(?:所)?(?:使用|采用|调用)(?:的模型|的型号|的)?(?:是|为)?|我是由\s*OpenAI\s*训练的|(?:i am |i'm |i’m )?chatgpt,? (?:running on|powered by)|(?:this |my )?(?:reply|answer|response) (?:used|uses|is from)|(?:the )?model for this (?:reply|answer|response)(?: is)?)`;
const declaration=new RegExp('^(?:(?:'+intro+'|'+direct+')[ ：:,，-]*)?('+modelName+')(?: *(?:模型)? *(?:生成|回复|作答|回答|提供|完成)?(?:的)?)?[!！。.]?$','i');

export function identify(text,tagged=false) {
  if(typeof text!=='string')return '';
  const tail=text.slice(-480).trim();
  if(!tail || /(?:^|\n)\s*(?:\x60{3}|~~~)[^\n]*$/u.test(tail))return '';
  const finalLine=tail.split(/\r?\n/).pop().trim();
  if(!finalLine || finalLine.startsWith('>') || /不确定|无法|可能|或许|not sure|probably|likely|maybe/i.test(finalLine))return '';
  const line=tagged?finalLine:finalLine.split(/(?:[。！？]|[.!?]\s+)\s*(?=\S)/).pop().trim();
  const value=line.replace(/[*_\x60]/g,'').replace(/[‑–−‐—－]/g,'-').replace(/\s+/g,' ').trim()
    .replace(/\s*[(（](?:high|low|medium|extra high|xhigh|extended|高|低|中|加长)[)）](?=[!！。.]?$)/i,'')
    .replace(/\s*·\s*Work(?=[!！。.]?$)/i,'-wm');
  const hit=value.match(declaration);
  if(!hit)return '';
  return hit[1].toLowerCase().replace(/^chatgpt/,'gpt').replace(/^gpt[ -]?/,'gpt-').replace(/^\d/,'gpt-$&').replaceAll(' ','-');
}

export const instruction = {
  zh:'请在回复最后另起一行写“SaysWho: 本轮实际模型的完整型号”，无法确定时写“SaysWho: unknown”。',
  en:'End with a separate line saying “SaysWho: <exact model for this reply>”. If unknown, write “SaysWho: unknown”.'
};

// Do not interfere with structured output, file turns, tools, lab prompts or edits.
const strictOutput=/(?:\b(?:jsonl?|yaml|xml|csv|tsv|diff|patch|code|sql|numbers?|integers?)\s+only\b|\b(?:only|exactly|strictly|valid|raw|pure)\s+(?:output\s+|return\s+|in\s+|with\s+|a\s+|the\s+|one\s+)*(?:jsonl?|yaml|xml|csv|tsv|sql|code|patch|diff|word|letter|number|line|answer|yes|no)\b|\b(?:reply|respond|return|output|print|say|answer) (?:with )?(?:only|exactly|just|in (?:jsonl?|xml|yaml|csv)|nothing but)\b|\b(?:no extra text|nothing else|verbatim|do not append)\b|(?:仅|只|严格|务必|直接)(?:需|要|允许|能|用|可|可以|按|给我)?(?:按|返回|回复|输出|生成|包含|回答|写|给出|提供|说|发|给|用|有|一个|一行|一字|JSON|代码|数字)|(?:不要|不得|禁止|不能)(?:解释|添加|附加|额外|包含|输出|任何)|(?:纯|合法|有效|标准)(?:文本|代码|数字|JSON)|(?:JSON|CSV|YAML|XML)\s*格式|至\s*355.{0,26}整数|不承载语义的整数|严格遵守.{0,10}格式)/iu;

export function prepare(text,inspect,enabled) {
  if(typeof text!=='string' || text.length>3*1024*1024) return {info:{}};
  let body;
  try {body=JSON.parse(text);}catch{return {info:{}};}
  const info=inspect(body);
  if(!enabled || info.ask==='manual')return {info};
  info.ask='skipped';
  const msg=body?.messages?.at?.(-1), content=msg?.content;
  const parts=content?.parts, prompt=parts?.[0];
  if (!info.requested || info.task || (body.action && body.action!=='next') ||
      !Array.isArray(body.messages) || body.messages.length!==1 || msg?.author?.role!=='user' ||
      !Array.isArray(parts) || parts.length!==1 || typeof prompt!=='string' ||
      (content.content_type && content.content_type!=='text') || !prompt.trim() ||
      msg.metadata?.attachments?.length || msg.metadata?.files?.length || body.attachments?.length || body.files?.length ||
      body.response_format || body.tools?.length || body.tool_choice || msg.metadata?.is_visually_hidden_from_conversation ||
      (msg.recipient && msg.recipient!=='all') || strictOutput.test(prompt) ||
      /\b(?:return|output|print|answer|respond|reply|produce|format|emit|generate)\s+(?:(?:as|in|with|a|an|single|valid|formatted|raw)\s+)*(?:jsonl?|xml|yaml|csv|tsv|sql|diff|patch|ndjson|toml)\b|(?:请|以|用|返回|输出|给我|生成|写成|转为)\s*(?:纯|合法|严格的)?\s*(?:jsonl?|csv|xml|yaml|sql|diff|补丁|代码块)|(?:不要|不能)有任何(?:其他|额外)/iu.test(prompt))return {info};
  const lang=/[\u3400-\u9fff]/.test(prompt)?'zh':'en';
  // Keep every other byte intact, including large numeric IDs, whitespace and
  // application-specific escapes. Leave ambiguous or encoded bodies alone.
  const token=JSON.stringify(prompt),start=text.indexOf(token);
  if (start<0 || start!==text.lastIndexOf(token))return {info};
  const replacement=JSON.stringify(prompt+'\n\n'+instruction[lang]);
  info.ask='auto';
  return {info,text:text.slice(0,start)+replacement+text.slice(start+token.length)};
}

// Only a tagged last line counts when the extension requested a declaration itself.
export function declarationAtEnd(text,mode) {
  if(!['auto','manual'].includes(mode) || typeof text!=='string')return '';
  if(mode==='auto' && !/^(?:[*_\x60]{0,3})sayswho(?:[*_\x60]{0,3})\s*[:：]/i.test(text.trim().split('\n').pop().trim()))return '';
  return identify(text,mode==='auto');
}
