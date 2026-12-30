import {clean,result,display} from './model.js';
import {translator} from './i18n.js';
const tabs=new Map();
chrome.runtime.onMessage.addListener((msg,origin)=>{
  if(origin.id!==chrome.runtime.id || origin.frameId!==0 || !origin.tab ||
    !/^https:\/\/(?:chatgpt\.com|chat\.openai\.com)\//.test(origin.url||''))return;
  const tabId=origin.tab.id;
  if(msg?.type==='lab') chrome.tabs.create({url:chrome.runtime.getURL('lab.html')}).catch(()=>{});
  if (msg?.type==='badge') {
    chrome.action.setBadgeBackgroundColor({tabId,color:'#ac4800'}).catch(()=>{});
    chrome.action.setBadgeText({tabId,text:msg.badge==='!'?'!':''}).catch(()=>{});
  }
  if (msg?.type==='notify') {
    const r=clean(msg.row),v=result(r);
    if (!v.alert || !chrome.notifications || Date.now()-(tabs.get(tabId)||0)<10000) return;
    tabs.set(tabId,Date.now());
    chrome.storage.local.get(['notify','quiet','lang']).then(p=>{
      if(!p.notify || p.quiet)return;
      const t=translator(p.lang);
      return chrome.notifications.create('sayswho-'+tabId,{
        type:'basic',iconUrl:chrome.runtime.getURL('icons/128.png'),title:'SaysWho · '+t('different'),
        message:display(r.requested)+' → '+display(v.value),priority:0
      });
    }).catch(()=>{});
  }
});
chrome.tabs.onRemoved.addListener(id=>tabs.delete(id));
