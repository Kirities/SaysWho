import {observe,eventKey,askKey} from './watch.js';
try {
  observe(window,safe => document.dispatchEvent(new CustomEvent(eventKey,{detail:safe})),
    ()=>!document.dispatchEvent(new Event(askKey,{cancelable:true})));
} catch { /* The isolated panel can still show a page label. */ }
