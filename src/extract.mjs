const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',thinsp:' ',ensp:' ',emsp:' ',ndash:'–',mdash:'—',laquo:'«',raquo:'»',rub:'₽'};
export function htmlText(html) {
  return html.replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<(?:br|\/?(?:p|li|div|h[1-6]|tr|td|section|article))\b[^>]*>/gi,' ')
    .replace(/<[^>]+>/g,'')
    .replace(/&(#x[\da-f]+|#\d+|[\w]+);/gi,(all,key)=>{
      if (key[0] !== '#') return entities[key.toLowerCase()] ?? all;
      const n = key[1].toLowerCase()==='x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
      return Number.isInteger(n) && n>0 && n<=0x10ffff ? String.fromCodePoint(n) : ' ';
    }).replace(/\s+/gu,' ').trim();
}
function normalize(text) { return text.toLowerCase().replace(/ё/g,'е').replace(/[‐‑‒–—−]/g,'-').replace(/\s+/gu,' ').trim(); }
export function inspectFact(fact, html, checkedAt) {
  const text = normalize(htmlText(html));
  const anchor = normalize(fact.match);
  const exact = text.includes(anchor);
  const linked = fact.key === 'email' && Array.from(html.matchAll(/href\s*=\s*["']mailto:([^"'?\s]+)[^"']*["']/gi),m=>m[1].toLowerCase()).includes(fact.value.toLowerCase());
  if(exact || linked) return {...fact,status:'verified',checkedAt};
  // Accept a changed quantity only when both the commercial subject and the
  // unit are captured. A delivery threshold must never become an order minimum.
  if(fact.capture==='order-kg'){
    const found=text.match(/минимальный заказ\s*[:—-]?\s*(\d+(?:[ \u00a0]\d{3})*)\s*кг/u);
    if(found) return {...fact,value:'Минимальный заказ — '+found[1]+' кг по условиям на главной',
      match:found[0],status:'extracted',checkedAt};
  }
  if(fact.capture==='currant-kg'){
    const found=text.match(/замороженная черная смородина\s+(\d+(?:[.,]\d{1,2})?)\s*₽\s*\/\s*кг/u);
    if(found) return {...fact,value:'Чёрная смородина — '+found[1]+' ₽/кг',
      match:found[0],status:'extracted',checkedAt};
  }
  if(fact.key==='email'){
    const candidates=[...new Set(Array.from(html.matchAll(/href\s*=\s*["']mailto:([^"'?\s]+)[^"']*["']/gi),m=>m[1].toLowerCase()))];
    const official=candidates.filter(email=>/^(?:sale|sales|office|info|order|zakaz)@[a-z\d.-]+\.[a-z]{2,}$/i.test(email)
      && email.split('@')[1]===fact.value.toLowerCase().split('@')[1]);
    if(official.length===1)return {...fact,value:official[0],match:official[0],status:'extracted',checkedAt};
  }
  return {...fact,status:'changed',checkedAt};
}
export async function fetchPage(url, fetcher=fetch) {
  const response = await fetcher(url, {redirect:'manual',signal:AbortSignal.timeout(5500),
    headers:{Accept:'text/html,application/xhtml+xml','User-Agent':'ProviantSourcing/1.0 (supplier catalog verification)'}});
  if (!response.ok || !/html/i.test(response.headers.get('content-type')||'')) throw Error('unavailable');
  const limit=2_000_000;
  if (Number(response.headers.get('content-length'))>limit) throw Error('too_large');
  const reader=response.body.getReader(), chunks=[];
  let size=0;
  try {
    while (true) {
      const part=await reader.read();
      if(part.done) break;
      size+=part.value.length;
      if(size>limit){await reader.cancel();throw Error('too_large');}
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(size);
  let p=0; for(const chunk of chunks){bytes.set(chunk,p);p+=chunk.length;}
  const prefix=new TextDecoder().decode(bytes.slice(0,2000));
  const encoding=(response.headers.get('content-type')+' '+prefix).match(/charset=["']?([\w-]+)/i)?.[1]||'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}
export async function inspectSupplier(supplier, fetcher=fetch, stamp=new Date().toISOString()) {
  const pages = [...new Set(supplier.facts.map(f=>f.url||supplier.url))];
  const pageResults = new Map();
  // Limit fan-out within a single supplier, even on a manual refresh.
  for(let i=0;i<pages.length;i+=2){
    await Promise.all(pages.slice(i,i+2).map(async url=>{
      try {pageResults.set(url,await fetchPage(url,fetcher));}
      catch {pageResults.set(url,null);}
    }));
  }
  return {...supplier, facts:supplier.facts.map(f=>{
    const html=pageResults.get(f.url||supplier.url);
    return html === null ? {...f,status:'unavailable',attemptedAt:stamp} : inspectFact(f,html,stamp);
  })};
}

export function applySavedChecks(current, report) {
  const saved = report?.byId?.[current.id];
  if (!saved || saved.length !== current.facts.length) return current;
  return {...current, facts:current.facts.map((fact, i) => {
    if (fact.status !== 'unavailable') return fact;
    return {...fact, ...saved[i], checkedAt:report.checkedAt, savedCheck:true};
  })};
}

