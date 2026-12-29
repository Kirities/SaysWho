import {observe, eventKey} from './watch.js';
try {
  observe(window,safe => document.dispatchEvent(new CustomEvent(eventKey,{detail:safe})));
} catch { /* The isolated panel can still show a page label. */ }
