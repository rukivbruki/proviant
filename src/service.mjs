// The generated Worker and the local HTTP server call the same request handler.
export function createService(catalog, assets, inspectSupplier, brief) {
  const suppliers = new Map(catalog.suppliers.map(s=>[s.id,s]));
  const recent=new Map(), pending=new Map();
  async function check(id) {
    const saved=recent.get(id);
    if(saved && saved.until>Date.now())return saved.data;
    if(pending.has(id))return pending.get(id);
    const task=inspectSupplier(suppliers.get(id)).then(data=>{
      const allFailed=data.facts.every(f=>f.status==='unavailable');
      recent.set(id,{data,until:Date.now()+(allFailed?60_000:900_000)});
      return data;
    }).finally(()=>pending.delete(id));
    pending.set(id,task);
    return task;
  }
  return async (request, env = {})=>{
    const url=new URL(request.url);
    const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'};
    const briefRoute = url.pathname.match(/^\/api\/brief\/([a-z0-9-]+)$/);
    if (briefRoute && brief) {
      const prepared=catalog.preparedBriefs?.[briefRoute[1]];
      if (prepared && request.method==='POST' && request.body===null) return Response.json(prepared);
      const supplier = suppliers.get(briefRoute[1]);
      return supplier ? brief(request, supplier, catalog.asOf, env) : new Response(null, {status:404});
    }
    if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{...headers,Allow:'GET, HEAD'}});
    const reply=(body,type,extra={})=>new Response(request.method==='HEAD'?null:body,{headers:{...headers,'Content-Type':type,...extra}});
    if(url.pathname==='/api/catalog')return reply(JSON.stringify({...catalog, aiBriefAvailable:Boolean(env.YANDEX_FOLDER_ID && (env.YANDEX_IAM_TOKEN || env.YANDEX_API_KEY))}),'application/json; charset=utf-8',{'Cache-Control':'public, max-age=60'});
    const found=url.pathname.match(/^\/api\/check\/([a-z0-9-]+)$/);
    if(found && suppliers.has(found[1]))return reply(JSON.stringify(await check(found[1])),'application/json; charset=utf-8',{'Cache-Control':'no-store','Access-Control-Allow-Origin':'https://balticbridge-lg.sourcecraft.site'});
    const item=Object.hasOwn(assets,url.pathname)?assets[url.pathname]:null;
    if(!item)return new Response('Страница не найдена',{status:404,headers});
    const [mime,content,binary]=item;
    const body=binary?Uint8Array.from(atob(content),c=>c.charCodeAt(0)):content;
    const meta={};
    if(mime.includes('html'))meta['Content-Security-Policy']="default-src 'self'; style-src 'self'; img-src 'self' data:; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
    if(url.pathname.endsWith('.zip'))meta['Content-Disposition']='attachment; filename="proviant-source.zip"';
    return reply(body,mime,meta);
  };
}

