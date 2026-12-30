import {client} from './client.js';
import {observe} from './watch.js';
if (window.top===window && !document.getElementById('sayswho-route-indicator')) {
  const instance=client({});
  try {observe(window,value=>instance.receive(JSON.parse(value)),()=>instance.api.prefs().ask);} catch {}
}
