import {categories} from './domain.mjs';

export function initTour(prepareCatalog) {
  const get = id => document.getElementById(id);
  const dialog = get('tour');
  const launch = get('start-tour');
  const steps = [
    ['#start-guide','Задайте условия закупки','«Быстрый подбор» спросит, что вы закупаете, куда нужна доставка и какую партию или бюджет учитывать.'],
    ['#cards .choice','Сравните поставщиков','Отметьте до трёх компаний и откройте «Сравнение» вверху страницы. Минимальный заказ, цены и доставка окажутся рядом в одной таблице.'],
    ['#cards .brief-shortcut','Подготовьтесь к звонку','Нажмите «Вопросы ИИ» со значком искры. Откроются готовые вопросы для звонка. Рядом с каждым есть ссылки на условия поставщика.']
  ];
  let visibleSteps, index, target, restore, previousScroll;
  function position() {
    if (!dialog.open || !target) return;
    const box = target.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const edge = 12;
    dialog.style.maxWidth = (width-2*edge)+'px';
    dialog.style.maxHeight = Math.max(100,height-box.height-3*edge)+'px';
    const left = Math.max(edge,Math.min(box.left,width-dialog.offsetWidth-edge));
    const below = box.bottom+edge;
    const above = box.top-dialog.offsetHeight-edge;
    const top = below+dialog.offsetHeight<=height-edge ? below : Math.max(edge,above);
    dialog.style.left = left+'px';
    dialog.style.top = top+'px';
  }
  function paint() {
    target?.classList.remove('tour-target');
    const [selector,title,text] = visibleSteps[index];
    target = document.querySelector(selector);
    target.classList.add('tour-target');
    get('tour-progress').textContent = 'Шаг '+(index+1)+' из '+visibleSteps.length;
    get('tour-title').textContent = title;
    get('tour-text').textContent = text;
    get('tour-back').hidden = index===0;
    get('tour-next').textContent = index===visibleSteps.length-1 ? 'Готово' : 'Далее';
    dialog.scrollTop = 0;
    target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    position();
    const box = target.getBoundingClientRect();
    const popup = dialog.getBoundingClientRect();
    if (popup.top<box.bottom+8 && popup.bottom>box.top-8) {
      const gap = 12;
      const offset = box.top-(popup.height+2*gap);
      if(window.scrollY+offset>=0) window.scrollBy({top:offset,behavior:'instant'});
      else window.scrollBy({top:box.bottom-(document.documentElement.clientHeight-popup.height-2*gap),behavior:'instant'});
      position();
    }
    get('tour-title').focus({preventScroll:true});
  }
  launch.addEventListener('click',()=>{
    previousScroll = [window.scrollX,window.scrollY];
    restore = prepareCatalog();
    visibleSteps = steps.filter(([selector])=>document.querySelector(selector));
    index = 0;
    dialog.showModal();
    paint();
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,{passive:true});
  });
  get('tour-back').addEventListener('click',()=>{index--;paint()});
  get('tour-next').addEventListener('click',()=>{
    if (index===visibleSteps.length-1) dialog.close();
    else {index++;paint()}
  });
  get('tour-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    window.removeEventListener('resize',position);
    window.removeEventListener('scroll',position);
    target?.classList.remove('tour-target');
    restore();
    launch.focus({preventScroll:true});
    window.scrollTo(...previousScroll);
  });
}

export function initGuide({getRequest, count, apply}) {
  const byId = id => document.getElementById(id);
  const dialog = byId('guide');
  const content = byId('guide-step');
  const titles = ['Что закупаете?', 'Куда и сколько?', 'Как проверить результат'];
  let step = 0;
  let draft;
  function paint() {
    byId('guide-progress').textContent = 'Шаг '+(step+1)+' из 3';
    byId('guide-title').textContent = titles[step];
    byId('guide-back').hidden = step === 0;
    byId('guide-next').textContent = step === 2 ? 'Показать поставщиков' : 'Далее';
    if (step === 0) {
      content.innerHTML = '<fieldset><legend class="sr-only">Категория закупки</legend>'+
        Object.entries(categories).map(([id,name])=>'<label class="guide-option"><input type="radio" name="kind" value="'+id+'"> '+name+'</label>').join('')+'</fieldset>';
      content.querySelector('[value="'+draft.category+'"]').checked = true;
    } else if (step === 1) {
      content.innerHTML = '<label for="guide-city">Регион закупки</label><select id="guide-city"><option value="">Все регионы</option><option>Москва</option><option>Санкт-Петербург</option></select>'+
        '<label for="guide-quantity">'+(draft.category==='berries'?'Партия, кг':'Бюджет заказа, ₽')+'</label><input id="guide-quantity" type="number" step="any" min="0.01" inputmode="decimal" placeholder="Без ограничения">';
      byId('guide-city').value = draft.city;
      byId('guide-quantity').value = draft.quantity;
    } else {
      content.innerHTML = '<p class="guide-summary"></p><ol class="guide-tips"><li><strong>Откройте карточку.</strong> Рядом с условиями заказа есть ссылка на страницу поставщика.</li><li><strong>Сравните до трёх компаний.</strong> Отметьте их в каталоге и откройте «Сравнение».</li><li><strong>Подготовьте звонок.</strong> В карточке доступны вопросы по фактам и черновик запроса.</li></ol>';
      const amount=draft.quantity ? draft.quantity+(draft.category==='berries'?' кг':' ₽') : 'без ограничения партии';
      content.querySelector('.guide-summary').textContent = [categories[draft.category],draft.city||'все регионы',amount].join(' · ')+'. Найдено поставщиков: '+count(draft)+'.';
    }
    byId('guide-title').focus();
  }
  byId('start-guide').addEventListener('click',()=>{
    const current = getRequest();
    draft = {category:current.category||'berries',city:current.city,quantity:current.quantity,query:''};
    step=0;
    dialog.showModal();
    paint();
  });
  function capture() {
    if(step===0){
      const choice=content.querySelector('input:checked').value;
      if(draft.category!==choice) draft.quantity='';
      draft.category=choice;
    }
    if(step===1){draft.city=byId('guide-city').value;draft.quantity=byId('guide-quantity').value;}
  }
  byId('guide-form').addEventListener('submit',event=>{
    event.preventDefault();
    capture();
    if(step===2){dialog.close();apply(draft);return;}
    step++;paint();
  });
  byId('guide-back').addEventListener('click',()=>{capture();step--;paint();});
  byId('guide-close').addEventListener('click',()=>dialog.close());
}
