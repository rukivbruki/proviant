import {initGuide,initTour} from './guide.mjs';
import {categories, fields, initial, facts, known, assess, search, inquiry} from './domain.mjs';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const date=s=>new Date(s.length===10?s+'T12:00:00Z':s).toLocaleDateString('ru-RU',{year:'numeric',month:'short',day:'numeric',timeZone:'Europe/Moscow'});
const host=u=>new URL(u).hostname.replace(/^www\./,'');
const read=key=>{try{return JSON.parse(localStorage.getItem('proviant.v1.'+key)||'null')}catch{return null}};
const save=(key,v)=>{try{localStorage.setItem('proviant.v1.'+key,JSON.stringify(v));return true}catch{return false}};
const request={...initial}, qs=new URLSearchParams(location.search);
for(const key of Object.keys(initial)) request[key]=qs.get(key)||'';
if(!Object.hasOwn(categories,request.category)){request.category='';request.quantity=''}
if(!['Москва','Санкт-Петербург'].includes(request.city)) request.city='';
if(!Number.isFinite(+request.quantity)||+request.quantity<=0)request.quantity='';
let suppliers=[], snapshot, selected=new Set(), active=null, mode='catalog', timer, detailStatus='', busy=false;
const latest=new Map();
const briefStates = new Map();
let aiBriefAvailable = false;
let preparedBriefs = {};
const staticCatalog = document.querySelector('meta[name="proviant-static"]') !== null;
let sourceChecks;
const initialSuppliers = new Map();
const savedNotes=read('notes');
const notes=savedNotes&&typeof savedNotes==='object'&&!Array.isArray(savedNotes)?savedNotes:{};
const icon=category=>'<span class="icon-tile '+category+'" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+(category==='berries'?'<circle cx="10" cy="18" r="4.3"/><circle cx="21" cy="17" r="4.3"/><circle cx="16" cy="24" r="4.2"/><path d="M15 14c.5-4 3-7 6-9M16 12c-4 0-7-2-8-5 4-1 7 0 9 2"/>':'<path d="m4 11 12-6 12 6-12 6zM5 12v10l11 6 11-6V12M16 17v11M10 8l12 6"/>')+'</svg></span>';
const stateTag=d=>'<span class="status '+d.state+'">'+esc(d.title)+'</span>';
const aiIcon='<svg class="ai-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m9.5 3.5 2.2 6.3L18 12l-6.3 2.2-2.2 6.3-2.2-6.3L1 12l6.3-2.2zM19 2l1.2 3.3L23 6.5l-2.8 1.2L19 11l-1.2-3.3L15 6.5l2.8-1.2z"/></svg>';
const missing='<span class="missing">Уточнить у поставщика</span>';
function msg(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,2400)}
function ref(s,f){return '<a class="ref" target="_blank" rel="noopener noreferrer" aria-label="'+esc(host(f.url||s.url))+' — источник: '+esc(fields[f.key])+', '+esc(s.name)+'" href="'+esc(f.url||s.url)+'">'+esc(host(f.url||s.url))+' ↗</a>'}
function renderFact(s,f){
  let value=esc(f.value);
  if(f.status!=='changed' && f.key==='email')value='<a href="mailto:'+esc(f.value)+'">'+value+'</a>';
  if(f.status!=='changed' && f.key==='phone')value='<a href="tel:'+esc(f.value.replace(/[^\d+]/g,''))+'">'+value+'</a>';
  const flag={changed:'Ориентир из среза. Фрагмент больше не найден.',unavailable:'Из среза. Страница недоступна при проверке.',verified:'Фрагмент найден '+(f.checkedAt?date(f.checkedAt):''),extracted:'Извлечено со страницы '+(f.checkedAt?date(f.checkedAt):'')}[f.status];
  const provenance=f.savedCheck?' Сохранённая сверка.':'';
  return '<div class="fact">'+value+' '+ref(s,f)+(flag?'<small class="'+(['changed','unavailable'].includes(f.status)?'field-note':'muted')+'">'+esc(flag+provenance)+'</small>':'')+'</div>';
}
const fieldCell=(s,k)=>facts(s,k).map(f=>renderFact(s,f)).join('')||missing;
const short=(s,k)=>known(s,k).map(f=>esc(f.value)).join(' · ')||missing;
function card({s, decision}) {
  return `<article class="supplier">
    <div class="card-head">
      <div class="supplier-ident">
        ${icon(s.category)}
        <div>
          <div class="mini">${categories[s.category]}</div>
          <h3><button data-open="${s.id}" class="title-btn" aria-haspopup="dialog">${esc(s.name)}</button></h3>
        </div>
      </div>
      ${stateTag(decision)}
    </div>
    <p class="product">${short(s, 'product')}</p>
    <dl class="card-meta">
      <div><dt>География</dt><dd>${short(s, 'geography')}</dd></div>
      <div><dt>Минимальный заказ</dt><dd>${short(s, 'minimum')}</dd></div>
    </dl>
    <div class="card-foot">
      <label class="choice"><input type="checkbox" data-select="${s.id}" aria-label="Сравнить: ${esc(s.name)}" ${selected.has(s.id) ? 'checked' : ''}>Сравнить</label>
      ${preparedBriefs[s.id]?.questions?.length ? `<button class="brief-shortcut" data-open="${s.id}" data-open-brief aria-label="Вопросы ИИ для первого звонка — ${esc(s.name)}" aria-haspopup="dialog">${aiIcon}Вопросы ИИ</button>` : ''}
      <button class="open-btn" aria-label="Карточка поставщика ${esc(s.name)}" data-open="${s.id}" aria-haspopup="dialog">Карточка поставщика</button>
    </div>
  </article>`;
}
function filters(){
  Object.keys(initial).forEach(k=>$(k).value=request[k]);
  $('volume-field').hidden=!request.category;
  $('quantity-label').textContent=request.category==='berries'?'Партия, кг':'Бюджет заказа, ₽';
}
function syncUrl(){
  const url=new URL(location.href);url.search='';
  Object.entries(request).forEach(([k,v])=>{if(v)url.searchParams.set(k,v)});
  if(mode==='compare')url.searchParams.set('compare',[...selected].join(','));
  history.replaceState(null,'',url);
}
function catalog(){
  const items=search(suppliers,request);
  $('found').textContent=String(items.length);
  $('results-announcement').textContent='Найдено поставщиков: '+items.length;
  $('cards').innerHTML=items.map(card).join('')||'<div class="empty"><h3>Совпадений нет</h3><p>Попробуйте другую категорию, регион или более короткое название товара.</p><button class="secondary" data-reset>Сбросить параметры</button></div>';
}
const matchingReq=s=>s.category===request.category?request:{...request,quantity:'',category:''};
function renderCompare(){
  const list=[...selected].map(id=>suppliers.find(s=>s.id===id)).filter(Boolean);
  if(!list.length){$('comparison').innerHTML='<div class="empty"><h2>Сравнение пока пусто</h2><p>Отметьте до трёх поставщиков в каталоге, чтобы сопоставить их условия.</p><button class="primary" data-catalog>Выбрать поставщиков</button></div>';return}
  const keys=['product','geography','minimum','price','delivery','documents','phone','email'];
  $('comparison').innerHTML='<div class="compare-actions"><h2 class="compare-title">Выбранные компании · '+list.length+'/3</h2><button class="secondary" data-catalog>Вернуться в каталог</button></div><div class="notice">Цены приведены для конкретных товаров и партий. Для закупки запросите предложение по одной спецификации.</div><div class="compare-table" role="region" aria-label="Сравнение условий" tabindex="0"><table><caption class="sr-only">Условия закупки по выбранным компаниям</caption><thead><tr><th scope="col">Условие</th>'+list.map(s=>'<th scope="col"><button data-open="'+s.id+'" class="title-btn">'+esc(s.name)+'</button><button class="text-btn" data-remove="'+s.id+'" aria-label="Убрать '+esc(s.name)+' из сравнения">Убрать</button></th>').join('')+'</tr></thead><tbody><tr><th scope="row">По вашему запросу</th>'+list.map(s=>'<td>'+stateTag(assess(s,matchingReq(s)))+'</td>').join('')+'</tr>'+keys.map(k=>'<tr><th scope="row">'+fields[k]+'</th>'+list.map(s=>'<td>'+fieldCell(s,k)+'</td>').join('')+'</tr>').join('')+'<tr><th scope="row">Мои заметки</th>'+list.map(s=>'<td>'+esc(notes[s.id]||'—')+'</td>').join('')+'</tr></tbody></table></div>';
}
function render(){
  $('count').textContent=String(selected.size);$('catalog').hidden=mode!=='catalog';$('comparison').hidden=mode!=='compare';
  $('catalog-tab').classList.toggle('active',mode==='catalog');$('compare-tab').classList.toggle('active',mode==='compare');
  $('catalog-tab').setAttribute('aria-pressed',mode==='catalog');$('compare-tab').setAttribute('aria-pressed',mode==='compare');
  $('page-title').textContent=mode==='catalog'?'Подбор поставщиков':'Сравнение поставщиков';
  $('subtitle').textContent=mode==='catalog'?'Сопоставьте ассортимент, условия заказа и доставку до первого звонка.':'Условия, источники и контакты выбранных компаний в одной таблице.';
  if(mode==='catalog')catalog();else renderCompare();
  syncUrl();
}
function reset(){Object.assign(request,initial);filters();render()}
function toggle(id,remove=false){
  if(remove||selected.has(id))selected.delete(id);
  else if(selected.size<3) selected.add(id);
  else{msg('Можно сравнить до трёх поставщиков');document.querySelectorAll('[data-select="'+id+'"]').forEach(el=>el.checked=false);return}
  save('selection',[...selected]);render();
  const next=remove ? (document.querySelector('[data-remove]') || document.querySelector('[data-catalog]')) : document.querySelector('[data-select="'+id+'"]');
  next?.focus({preventScroll:true});
}
let dialogOrigin;
function detail(id, show = true, trigger = document.activeElement) {
  if(show)dialogOrigin=trigger;
  active = id;
  const s = suppliers.find(company => company.id === id);
  if (!s) return;
  const decision = assess(s, matchingReq(s));
  const reasons = decision.notes.map(note =>
    `<li>${esc(note.text)} ${note.evidence.map(f => ref(s, f)).join(' ')}</li>`
  ).join('');
  const conditions = Object.keys(fields).filter(key => key !== 'product').map(key =>
    `<dt>${fields[key]}</dt><dd>${fieldCell(s, key)}</dd>`
  ).join('');
  const briefFirst = dialogOrigin?.hasAttribute('data-open-brief') && preparedBriefs[id];
  if (briefFirst) briefStates.set(id,preparedBriefs[id]);
  const brief = `<section class="brief-section" aria-labelledby="brief-title">
    <h3 id="brief-title" class="modal-section" tabindex="-1">${aiIcon}Вопросы ИИ для первого звонка</h3>
    <p class="muted">${preparedBriefs[id]
      ? 'Вопросы ИИ подготовлены по условиям поставщика на '+date(preparedBriefs[id].asOf||snapshot)
      : 'Вопросы составляются на основе опубликованных условий поставщика.'}</p>
    <button class="secondary" id="show-ai-questions"${briefFirst?' hidden':''}>Подготовить вопросы ИИ</button>
    <div id="brief-result" aria-live="polite"></div>
  </section>`;
  $('detail-content').innerHTML = `
    <div class="modal-top">
      <div><div class="mini">${categories[s.category]}</div><h2 id="modal-title" tabindex="-1">${esc(s.name)}</h2></div>
      <button class="x" id="close" type="button" aria-label="Закрыть карточку"></button>
    </div>
    ${briefFirst ? brief : ''}
    <p class="detail-sub">${short(s, 'product')}</p>
    <div class="decision">${stateTag(decision)}<ul>${reasons}</ul></div>
    <h3 class="modal-section">Коммерческие условия</h3>
    <dl class="data-list">${conditions}</dl>
    <div class="muted">Ассортимент ${fieldCell(s, 'product')}</div>
    <div class="toolbar">
      <a class="secondary" target="_blank" rel="noopener noreferrer" href="${esc(s.url)}">Сайт поставщика ↗</a>
      <button class="secondary" id="refresh" ${busy ? 'disabled' : ''}>${busy ? 'Проверяем страницы…' : 'Сверить с источниками'}</button>
    </div>
    <p class="muted dialog-status" role="status" id="check-status">${esc(detailStatus || 'Исходный срез от ' + date(snapshot))}</p>
    ${briefFirst ? '' : brief}
    <label for="note" class="note-label">Моя заметка</label>
    <textarea id="note" maxlength="2500" placeholder="Например, договорились о пробной партии">${esc(notes[id] || '')}</textarea>
    <p class="muted" id="note-status">Сохраняется в этом браузере.</p>
    <h3 class="modal-section">Запрос поставщику</h3>
    <p class="muted">Текст можно отредактировать перед отправкой.</p>
    <div class="toolbar"><button class="primary" id="draft">Подготовить запрос</button></div>
    <div id="rfq" hidden>
      <label class="note-label" for="rfq-text">Текст запроса</label>
      <textarea id="rfq-text" rows="6"></textarea>
      <div class="toolbar"><button class="secondary" id="copy-rfq">Скопировать</button></div>
    </div>`;
  showBrief(id);
  $('detail').setAttribute('aria-labelledby', 'modal-title');
  if (show && !$('detail').open) { $('detail').showModal(); $(briefFirst?'brief-title':'modal-title').focus({preventScroll:true}); $('detail').scrollTop=0; }
}
function showBrief(id) {
  if (active !== id || !$('brief-result')) return;
  const button = $('show-ai-questions');
  if (!aiBriefAvailable && !preparedBriefs[id]) {
    button.hidden = true;
    $('brief-result').textContent = 'Для этой карточки вопросы ИИ пока недоступны. Ниже можно подготовить запрос поставщику.';
    return;
  }
  const state = briefStates.get(id);
  button.disabled = state?.pending || Boolean(state?.questions);
  button.textContent = state?.pending ? 'Готовим вопросы…' : state?.questions ? 'Вопросы подготовлены' : preparedBriefs[id] ? 'Показать вопросы ИИ' : 'Подготовить вопросы ИИ';
  const panel = $('brief-result');
  if (!state?.questions) {
    panel.textContent = state?.message || '';
    return;
  }
  const list = document.createElement('ol');
  for (const question of state.questions) {
    const row = document.createElement('li');
    row.append(document.createTextNode(question.text));
    for (const fact of question.evidence) {
      const link = document.createElement('a');
      link.href = fact.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'ref';
      link.textContent = fact.value;
      row.append(document.createElement('br'), link);
    }
    list.append(row);
  }
  panel.replaceChildren(list);
}

async function openAiQuestions(id) {
  if (!id || briefStates.get(id)?.pending) return;
  if(preparedBriefs[id]){briefStates.set(id,preparedBriefs[id]);showBrief(id);return;}
  if(staticCatalog)return;
  briefStates.set(id, {pending:true});
  showBrief(id);
  try {
    const response = await fetch('/api/brief/' + id, {method:'POST',signal:AbortSignal.timeout(42_000)});
    const result = await response.json();
    if (response.ok && Array.isArray(result.questions)) briefStates.set(id, result);
    else briefStates.set(id, {message:result.code === 'not_configured'
      ? 'Вопросы ИИ пока недоступны. Ниже можно подготовить запрос поставщику.'
      : 'Не удалось подготовить вопросы. Попробуйте чуть позже.'});
  } catch {
    briefStates.set(id, {message:'Не удалось получить ответ от модели. Попробуйте ещё раз.'});
  }
  showBrief(id);
}

async function refresh(){
  if(busy||!active)return;const id=active;busy=true;$('refresh').setAttribute('aria-disabled','true');$('check-status').textContent='Идёт проверка открытых страниц…';
  try{
    let update;
    if(staticCatalog){
      const {inspectSupplier,applySavedChecks}=await import('./extract.mjs');
      const browserFetch=(url,options)=>fetch(url,{...options,credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'text/html,application/xhtml+xml'}});
      const current=await inspectSupplier(initialSuppliers.get(id),browserFetch);
      update=applySavedChecks(current,sourceChecks);
    }else{
      const response=await fetch('/api/check/'+id,{signal:AbortSignal.timeout(35000)});
      if(!response.ok)throw Error();
      update=await response.json();
    }
    const idx=suppliers.findIndex(s=>s.id===id);suppliers[idx]=update;
    const good=update.facts.filter(f=>['verified','extracted'].includes(f.status)).length;
    const changed=update.facts.filter(f=>f.status==='changed').length;
    const failed=update.facts.filter(f=>f.status==='unavailable').length;
    const stored=update.facts.filter(f=>f.savedCheck).length;
    const origin=stored?' Браузер не смог прочитать все источники. Сохранённая сверка от '+date(sourceChecks.checkedAt)+' охватывает '+stored+' из '+update.facts.length+' условий.':'';
    latest.set(id,'Подтверждено — '+good+'. Требует сверки — '+changed+'. Недоступно — '+failed+'.'+origin);
  }catch{latest.set(id,'Сверка сейчас недоступна. Сохранённые условия и ссылки остаются в карточке.')}
  finally{busy=false;render();if(active){detailStatus=latest.get(active)||'';const focused=document.activeElement?.id;const draft=$('rfq')&&!$('rfq').hidden ? $('rfq-text').value:null;detail(active,false);if(draft!==null){$('rfq').hidden=false;$('rfq-text').value=draft}if(focused)$(focused)?.focus({preventScroll:true})}}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.open){detailStatus=latest.get(b.dataset.open)||'';detail(b.dataset.open,true,b);return}
  if(b.hasAttribute('data-reset')||b.id==='reset'){reset();return}
  if(b.dataset.remove){toggle(b.dataset.remove,true);return}
  if(b.hasAttribute('data-catalog')||b.id==='catalog-tab'||b.id==='compare-tab'){mode=b.id==='compare-tab'?'compare':'catalog';render();window.scrollTo(0,0);$('page-title').focus({preventScroll:true});return}
  if(b.id==='sample'){Object.assign(request,{query:'клубника',category:'berries',city:'Санкт-Петербург',quantity:'300'});filters();render()}
  if(b.id==='sort-info'){$('sort-help').hidden=!$('sort-help').hidden;b.setAttribute('aria-expanded',!$('sort-help').hidden)}
  if(b.id==='close')$('detail').close();
  if(b.id==='refresh')await refresh();
  if(b.id==='show-ai-questions')await openAiQuestions(active);
  if(b.id==='draft'){const s=suppliers.find(s=>s.id===active);$('rfq').hidden=false;$('rfq-text').value=inquiry(s,matchingReq(s));$('rfq-text').focus()}
  if(b.id==='copy-rfq'){try{await navigator.clipboard.writeText($('rfq-text').value);b.textContent='Скопировано'}catch{$('rfq-text').select();b.textContent='Текст выделен'}}
});
document.addEventListener('change',e=>{if(e.target.dataset.select)toggle(e.target.dataset.select)});
document.addEventListener('input',e=>{
  if(e.target.id==='note'){notes[active]=e.target.value;$('note-status').textContent=save('notes',notes)?'Заметка сохранена в этом браузере.':'Хранилище браузера недоступно.';return}
  if(!Object.hasOwn(initial,e.target.id))return;
  request[e.target.id]=e.target.value;
  if(e.target.id==='category'){request.quantity='';filters()}
  if(e.target.id==='quantity' && !(+request.quantity>0))request.quantity='';
  render();
});
$('detail').addEventListener('close',()=>{const id=active;active=null;if(mode==='compare')renderCompare();const origin=dialogOrigin?.isConnected?dialogOrigin:document.querySelector('[data-open="'+id+'"]');origin?.focus({preventScroll:true})});
$('detail').addEventListener('click',e=>{if(e.target===$('detail'))$('detail').close()});
async function start(){
 try{
  const response=await fetch(staticCatalog ? './catalog.json' : '/api/catalog');if(!response.ok)throw Error();
  const data=await response.json();suppliers=data.suppliers;snapshot=data.asOf;preparedBriefs=data.preparedBriefs||{};sourceChecks=data.sourceChecks;aiBriefAvailable=data.aiBriefAvailable===true;$('as-of').textContent=date(snapshot);
  for(const supplier of suppliers)initialSuppliers.set(supplier.id,supplier);
  const local=read('selection');
  const ids=qs.has('compare')?qs.get('compare').split(','):Array.isArray(local)?local:[];
  selected=new Set(ids.filter(id=>suppliers.some(s=>s.id===id)).slice(0,3));
  if(qs.has('compare'))mode='compare';
  filters();render();
  $('start-tour').disabled=false;
 }catch{$('cards').innerHTML='<div class="empty"><h3>Каталог не загрузился</h3><p>Обновите страницу, чтобы повторить запрос.</p><a href="./">Повторить</a></div>'}
}
initGuide({
  getRequest:()=>({...request}), count:criteria=>search(suppliers,criteria).length,
  apply:criteria=>{Object.assign(request,criteria);mode='catalog';filters();render();$('results-title').focus();}
});
initTour(()=>{
  const previousMode=mode, previousRequest={...request};
  mode='catalog';
  if(!search(suppliers,request).length)Object.assign(request,initial);
  filters();render();
  return ()=>{mode=previousMode;Object.assign(request,previousRequest);filters();render()};
});
start();

