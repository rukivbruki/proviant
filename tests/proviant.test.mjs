import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initial,search,assess,batchFit,facts,inquiry,fields} from '../public/domain.mjs';
import {htmlText,inspectFact,inspectSupplier,fetchPage,applySavedChecks} from '../src/extract.mjs';
import {createService} from '../src/service.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('../data/catalog.json',import.meta.url)));
const all=catalog.suppliers;
const by=id=>all.find(s=>s.id===id);
const req=(x={})=>({...initial,...x});
const spb='Санкт-Петербург';
const berry=req({category:'berries',city:spb,quantity:'300'});
const fake=html=>new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}});
test('saved checks fill unreadable sources and preserve fresh results',()=>{
 const current={id:'example',facts:[{status:'unavailable'},{status:'changed'},{status:'verified'}]};
 const report={checkedAt:'2026-12-03T00:00:00Z',byId:{example:[{status:'verified'},{status:'verified'},{status:'unavailable'}]}};
 const merged=applySavedChecks(current,report);
 assert.deepEqual(merged.facts[0],{status:'verified',checkedAt:report.checkedAt,savedCheck:true});
 assert.deepEqual(merged.facts.slice(1),current.facts.slice(1));
 assert.equal(applySavedChecks(current,{}),current);
 assert.equal(applySavedChecks(current,{byId:{example:[]}}),current);
});
test('all catalog facts have provenance and region is separate from office',()=>{
 assert.equal(all.length,10);
 assert.equal(new Set(all.map(s=>s.id)).size,all.length);
 for(const s of all){
 assert.ok(facts(s,'product').length && facts(s,'geography').length);
 assert.ok(facts(s,'email').length||facts(s,'phone').length);
 for(const f of s.facts){
  assert.ok(Object.hasOwn(fields,f.key)&&f.value&&f.match);
  const u=new URL(f.url||s.url);
  assert.equal(u.protocol,'https:');assert.equal(u.hostname,new URL(s.url).hostname);
 }}
 assert.equal(assess(by('frozen-berry'),berry).city,'national');
});
test('berry sample finds two suppliers with actual strawberry products',()=>{
 assert.deepEqual(new Set(search(all,{...berry,query:'КЛУБНИКА'}).map(x=>x.s.id)),new Set(['fs-trade','agropark']));
 assert.equal(search(all,req({query:'клубнику'})).length,2);
 assert.equal(search(all,req({query:'товаранет'})).length,0);
});
test('conflicting order and delivery thresholds retain both evidence URLs',()=>{
 const d=assess(by('fs-trade'),berry);
 assert.equal(d.batch,'clarify');assert.equal(d.state,'ask');
 const note=d.notes.find(n=>n.key==='minimum');
 assert.equal(note.evidence.length,2);
 assert.equal(batchFit(by('fs-trade'),{...berry,quantity:'100'}),'below');
 assert.equal(batchFit(by('fs-trade'),{...berry,city:'Москва'}),'below');
 assert.equal(batchFit(by('fs-trade'),{...berry,quantity:'500'}),'fits');
});
test('unknown carton mass, unscoped city and free-shipping threshold do not qualify',()=>{
 assert.equal(batchFit(by('impuls'),berry),'unknown');
 assert.equal(batchFit(by('newpack'),req({category:'packaging',quantity:'5000'})),'unknown');
 assert.equal(batchFit(by('geovita'),req({category:'packaging',quantity:'5000'})),'unknown');
});
test('ruble rule uses the requested city and counts the exact minimum',()=>{
 const r=req({category:'packaging',city:'Москва',quantity:'8000'});
 assert.equal(assess(by('geovita'),r).state,'hold');
 assert.equal(assess(by('geovita'),{...r,quantity:'10000'}).state,'ready');
 const proof=assess(by('geovita'),r).notes.find(n=>n.key==='geography').evidence;
 assert.deepEqual(proof.map(f=>f.value),['Москва']);
});
test('missing evidence is removed from ranking; unavailable pages preserve the snapshot',()=>{
 const s=by('greenea');
 const patch=status=>({...s,facts:s.facts.map(f=>f.key==='minimum'?{...f,status}:f)});
 const r=req({category:'packaging',city:spb,quantity:'2000'});
 assert.equal(batchFit(patch('changed'),r),'unknown');
 assert.equal(batchFit(patch('unavailable'),r),'fits');
});
test('markup, nonbreaking spaces and nested tags are normalized',()=>{
 assert.equal(htmlText('<style>ignore</style><p>A&nbsp;<b>B</b></p><script>stale</script>'),'A B');
 const f=facts(by('fs-trade'),'minimum')[0];
 assert.equal(inspectFact(f,'<p>Минимальный заказ: <b>500&nbsp;кг</b></p>','t').status,'verified');
 const change=inspectFact(f,'<p>Минимальный заказ: 650 кг</p>','t');
 assert.equal(change.status,'extracted');
 assert.equal(batchFit({...by('fs-trade'),facts:[change]}, {...berry,quantity:'600'}),'below');
 assert.equal(inspectFact(f,'<p>Доставка от 650 кг</p>','t').status,'changed');
});
test('SKU extraction cannot take a neighbouring product price',()=>{
 const f=facts(by('frozen-berry'),'price')[0];
 const page='<p>Клюква 460 ₽/кг</p><p>Замороженная черная смородина 490 ₽/кг</p>';
 assert.equal(inspectFact(f,page,'t').value,'Чёрная смородина — 490 ₽/кг');
 assert.equal(inspectFact(f,'<p>Черника 460 ₽/кг</p>','t').status,'changed');
});
test('business contact extraction rejects unrelated and ambiguous addresses',()=>{
 const f=facts(by('fs-trade'),'email')[0];
 assert.equal(inspectFact(f,'<a href="mailto:sales@fs-trade.ru">Отдел продаж</a>','t').value,'sales@fs-trade.ru');
 assert.equal(inspectFact(f,'<a href="mailto:info@other.ru">Info</a>','t').status,'changed');
});
test('source requests deduplicate pages and retain values on source failure',async()=>{
 const s=by('natural-frozen');let calls=0;
 const result=await inspectSupplier(s,async()=>{calls++;return fake('<p>г. Москва</p>')},'t');
 assert.equal(calls,1);assert.equal(result.facts.find(f=>f.key==='location').status,'verified');
 const failed=await inspectSupplier(s,async()=>new Response('blocked',{status:403}),'t');
 assert.ok(failed.facts.every(f=>f.status==='unavailable'));
});
test('parser rejects redirects and oversized responses',async()=>{
 await assert.rejects(fetchPage('https://example.org',async()=>new Response(null,{status:302,headers:{Location:'https://elsewhere.test'}})));
 await assert.rejects(fetchPage('https://example.org',async()=>new Response('x',{headers:{'Content-Type':'text/html','Content-Length':'3000000'}})));
});
test('HTTP handler serves catalog, permits only listed IDs, and coalesces checks',async()=>{
 let calls=0;const api=createService(catalog,{},async s=>{calls++;return s});
 const get=p=>api(new Request('https://local.test'+p));
 assert.equal((await (await get('/api/catalog')).json()).suppliers.length,10);
 assert.equal((await get('/api/check/no-such-id')).status,404);
 await Promise.all([get('/api/check/fs-trade'),get('/api/check/fs-trade')]);
 await get('/api/check/fs-trade');assert.equal(calls,1);
 assert.equal((await api(new Request('https://local.test/api/catalog',{method:'POST'}))).status,405);
});
test('buyer inquiry includes the requested volume and missing document question',()=>{
 const r=req({category:'berries',city:'Москва',quantity:'300'});
 assert.match(inquiry(by('natural-frozen'),r),/300 кг/);
 assert.match(inquiry(by('natural-frozen'),r),/документы/);
});

