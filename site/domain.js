export const categories = { berries: 'Замороженные ягоды', packaging: 'Пищевая упаковка' };
export const fields = {
  product: 'Ассортимент', geography: 'География', location: 'База поставщика',
  minimum: 'Минимальный заказ', price: 'Пример цены', delivery: 'Доставка',
  documents: 'Документы', email: 'Почта', phone: 'Телефон'
};
export const initial = { query: '', category: '', city: '', quantity: '' };
export const fold = value => String(value ?? '').toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
export const facts = (s, key) => s.facts.filter(f => f.key === key);
export const usable = f => f.status !== 'changed';
export const known = (s, key) => facts(s, key).filter(usable);
const tokenize = text => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const stem = word => word.length > 4 ? word.replace(/(иями|ами|ями|ую|ые|ая|ия|ки|ка|ку|ов|ей|ом|ы|а|у|е|и)$/u, m => m.startsWith('к') ? 'к' : '') : word;

export function cityFit(s, city) {
  const regions = known(s, 'geography');
  return !city ? 'any' : regions.some(f => f.value === city) ? 'direct' :
    regions.some(f => f.value === 'Россия') ? 'national' : 'none';
}
function amountIn(fact, unit) {
  const pattern = unit === 'kg'
    ? /([\d][\d\s.,]*)\s*кг/i
    : /([\d][\d\s.,]*)\s*(?:₽|руб)/i;
  const raw = fact.match.match(pattern)?.[1];
  if (!raw) return null;
  const amount = Number(raw.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function localException(supplier, request, unit) {
  return known(supplier, 'delivery').find(fact => {
    const scope = fact.localDeliveryThreshold;
    if (scope?.city !== request.city || scope?.unit !== unit) return false;
    const floor = amountIn(fact, unit);
    return floor !== null && Number(request.quantity) >= floor;
  });
}

export function batchFit(s, request) {
  if (!request.quantity || !request.category || !Number.isFinite(+request.quantity) || +request.quantity <= 0) return 'any';
  const unit = request.category === 'berries' ? 'kg' : 'rub';
  const f = known(s, 'minimum').find(f => f.threshold?.unit === unit &&
    (!f.threshold.cities || f.threshold.cities.includes(request.city)));
  if (!f) return 'unknown';
  const amount = amountIn(f, unit);
  if (amount === null) return 'unknown';
  if (+request.quantity >= amount) return 'fits';
  return f.threshold.negotiable || localException(s, request, unit) ? 'clarify' : 'below';
}
// Each conclusion carries the predicate(s) a buyer can inspect in the card.
export function assess(s, request) {
  const city = cityFit(s, request.city), batch = batchFit(s, request);
  const notes = [];
  if (city === 'none') notes.push({key:'geography',text:'Для выбранного города зона обслуживания не подтверждена.'});
  if (city === 'direct') notes.push({key:'geography', text:'Город прямо указан в условиях поставщика.'});
  if (city === 'national') notes.push({key:'geography', text:'Заявлены поставки по России. Запросите срок и тариф до вашего адреса.'});
  if (batch !== 'any') notes.push({key:'minimum', text:{
    fits:'Объём запроса достигает опубликованного минимума.',
    below:'Запрос ниже опубликованного минимума.',
    clarify:'Запрос ниже обычного минимума. Уточните исключения.',
    unknown:'Сопоставимого минимального заказа для этого запроса нет.'
  }[batch]});
  const contact = known(s,'email').length || known(s,'phone').length;
  if (contact) notes.push({key:known(s,'email').length ? 'email':'phone', text:'Есть прямой контакт для запроса условий.'});
  for(const note of notes){
    const evidence = known(s,note.key);
    if(note.key==='geography'){
      const geo=city==='direct'?request.city:city==='national'?'Россия':null;
      note.evidence=evidence.filter(f=>f.value===geo);
    }else if(note.key==='minimum'){
      note.evidence=evidence;
      const local = localException(s, request, request.category === 'berries' ? 'kg' : 'rub');
      if (batch === 'clarify' && local) {
        note.text='Запрос ниже объявленного минимума заказа, но достигает порога доставки в вашем городе. Уточните, согласуют ли отгрузку.';
        note.evidence=[...evidence, local];
      }
    }else note.evidence=evidence.slice(0,1);
  }
  const state = batch === 'below' ? 'hold' : ['clarify','unknown'].includes(batch) || ['none','national'].includes(city) || !contact ? 'ask' : 'ready';
  const title = {ready:'Можно связаться', ask:'Уточнить условия', hold:'Ниже минимума'}[state];
  const info = ['minimum','price','delivery','documents'].filter(k => known(s,k).length).length;
  return {state, title, notes, info, city, batch};
}
export function search(suppliers, request) {
  const words = tokenize(request.query).map(stem);
  const result = suppliers.filter(s => {
    if (request.category && s.category !== request.category || cityFit(s, request.city) === 'none') return false;
    const tokens = tokenize([s.name, categories[s.category], ...known(s,'product').map(f=>f.value)].join(' '));
    return words.every(w => tokens.some(t => t.startsWith(w)));
  }).map(s => ({s, decision:assess(s, request)}));
  const order = {ready:0, ask:1, hold:2};
  return result.sort((a,b) => order[a.decision.state]-order[b.decision.state] ||
    Number(b.decision.city === 'direct')-Number(a.decision.city === 'direct') ||
    b.decision.info-a.decision.info || a.s.name.localeCompare(b.s.name,'ru'));
}
export function questions(s, req) {
  const asks=[];
  if (!known(s,'minimum').length || ['unknown','clarify','below'].includes(batchFit(s,req))) asks.push('Какой минимальный заказ возможен для нашей партии?');
  asks.push('Пришлите, пожалуйста, актуальную цену с учётом объёма и НДС.');
  if (req.city || !known(s,'delivery').length) asks.push('Каковы стоимость и срок доставки'+(req.city?(req.city==='Москва'?' в Москву':' в Санкт-Петербург'):' до нашего адреса')+'?');
  if (!known(s,'documents').length) asks.push('Какие документы на продукцию вы предоставляете?');
  return asks;
}
export function inquiry(s, req) {
  const volume = req.quantity && req.category ? ' Объём запроса — '+req.quantity+(req.category==='berries'?' кг.':' ₽.') : '';
  const subject=req.query.trim() || known(s,'product')[0]?.value || categories[s.category];
  return 'Здравствуйте! Интересует закупка. Товар — '+subject+'.'+volume+'\n\n'+questions(s,req).map(q=>'• '+q).join('\n');
}

