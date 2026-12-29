import markSource from '../art/icon.svg';
const lines = {
  clock:'M3 11a9 9 0 1 1 2.5 7.2 M3 5v6h5 M12 7v5l3 2',
  close:'M6 6l12 12 M18 6 6 18',
  pip:'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3 M12 12h9v7h-9z M7 8l3 3',
  details:'M9 6l6 6-6 6',
  left:'M15 6l-6 6 6 6',
  down:'M6 9l6 6 6-6',
  back:'M19 12H5m6-6-6 6 6 6',
  settings:'M4 7h8m4 0h4M4 17h4m4 0h8 M12 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0 M8 17a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  warn:'M4 6h4c6 0 5 12 11 12h1 m-4-4 4 4-4 4 M4 18h4c1.2 0 2.2-.7 3-2 m2.3-8c.8-1.4 1.7-2 3-2H20 m-4-4 4 4-4 4',
  good:'M4.5 12l5 5 10-10',
  caution:'M12 5v8m0 4v.5',
  idle:'M12 16v-5m0-4v-.2 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  live:'M3 12h4l3-7 4 14 3-7h4',
  shield:'M12 3c3 2 6 2.5 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6c2-.5 5-1 8-3 M9 12l2 2 4-4',
  panel:'M8 7H6a2 2 0 0 0-2 2v10h12v-2 M8 5h12v10H8z',
  evidence:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  copy:'M8 8h12v13H8z M4 16V4h12',
  arrow:'M4 12h15m-6-6 6 6-6 6',
  clear:'M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14m-8 4v6m4-6v6',
  drag:'M9 5h.1m5.9 0h.1M9 12h.1m5.9 0h.1M9 19h.1m5.9 0h.1',
};
const ns='http://www.w3.org/2000/svg';
export function icon(name,size=18,doc=document) {
  const svg = doc.createElementNS(ns,'svg');
  svg.setAttribute('width',String(size)); svg.setAttribute('height',String(size));
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  svg.setAttribute('fill','none');
  const path = doc.createElementNS(ns,'path');
  path.setAttribute('stroke','currentColor'); path.setAttribute('stroke-linecap','round');
  path.setAttribute('stroke-linejoin','round'); path.setAttribute('stroke-width',name==='drag'?'3':'1.8');
  path.setAttribute('d',lines[name] || lines.idle);
  svg.append(path);
  return svg;
}
// Draw the two paths directly so the mark works under restrictive page image policies.
const paths=[...markSource.matchAll(/<path ([^>]+)\/>/g)].map(match=>
  [...match[1].matchAll(/([a-z-]+)="([^"]+)"/g)].map(([,key,value])=>[key,value]));
export function logo(doc=document) {
  const mark=doc.createElement('span');
  mark.className='mark'; mark.setAttribute('aria-hidden','true');
  const svg=doc.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 256 256');
  for(const attributes of paths) {
    const path=doc.createElementNS(ns,'path');
    path.setAttribute('fill','#fff');
    for(const [key,value] of attributes)path.setAttribute(key,value);
    svg.append(path);
  }
  mark.append(svg);
  return mark;
}
